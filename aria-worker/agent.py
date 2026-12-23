import asyncio
import importlib
import json
import logging
import os
import sys
import time
from pathlib import Path
from urllib.parse import urlsplit

import aiohttp
from livekit import rtc
import httpx
from dotenv import load_dotenv
from livekit.agents import (
    APIStatusError, Agent, AgentServer, AgentSession, AutoSubscribe, JobContext, SessionConnectOptions,
    TurnHandlingOptions, cli, function_tool, inference, room_io,
)
from livekit.agents.types import APIConnectOptions
from livekit.plugins import groq
from openai import AsyncOpenAI

from budget import Budget, BudgetedSpeechSession, GroqTransport
from instructions import CUSTOMER_CARE_INSTRUCTIONS
from tools import build_tool_graph

load_dotenv(Path(__file__).resolve().parents[1] / ".env", override=False)


def prewarm(proc):
    # Import before a call starts so lazy SDK imports do not block its event loop.
    importlib.import_module("openai.pagination")


server_options = {"port": int(os.environ.get("PORT", "10000"))} if os.environ.get("RENDER") == "true" else {}
server = AgentServer(log_level="WARN", num_idle_processes=1, initialize_process_timeout=30,
                     setup_fnc=prewarm, **server_options)
logger = logging.getLogger("phoneify.aria")
MAX_CALL_SECONDS = 120  # Match the backend session limit.


def provider_error_details(error):
    # Log types and HTTP status only. Provider messages can contain user data.
    current = getattr(error, "error", error)
    types = []
    status = None
    seen = set()
    while isinstance(current, BaseException) and id(current) not in seen and len(types) < 6:
        seen.add(id(current))
        types.append(type(current).__name__)
        if isinstance(current, APIStatusError) and type(current.status_code) is int:
            if 100 <= current.status_code <= 599:
                status = current.status_code
        current = current.__cause__
    return " -> ".join(types) or "unknown", status


def render_config_ready():
    required = ("LIVEKIT_URL", "LIVEKIT_API_KEY", "LIVEKIT_API_SECRET", "GROQ_API_KEY", "ARIA_BACKEND_URL")
    return (os.environ.get("ARIA_ENABLED") == "true" and os.environ.get("ARIA_FREE_TIER_CONFIRMED") == "true"
            and all(os.environ.get(key) for key in required))


def backend_origin():
    value = os.environ.get("ARIA_BACKEND_URL", "http://localhost:4000").rstrip("/")
    parsed = urlsplit(value)
    local = parsed.hostname in {"localhost", "127.0.0.1", "::1"}
    if (not parsed.hostname or parsed.username or parsed.password or parsed.path or parsed.query or parsed.fragment
            or not (parsed.scheme == "https" or (local and parsed.scheme == "http"))):
        raise ValueError("Invalid backend origin")
    return value


class Aria(Agent):
    def __init__(self, run_tool):
        super().__init__(instructions=CUSTOMER_CARE_INSTRUCTIONS)
        self.run_tool = run_tool

    @function_tool()
    async def list_orders(self):
        """List the customer's five most recent orders."""
        return await self.run_tool("list_orders")

    @function_tool()
    async def order_status(self, order_ref: str):
        """Get the status using the reference returned by list_orders."""
        return await self.run_tool("order_status", order_ref)

    @function_tool()
    async def explain_valuation(self, order_ref: str):
        """Explain a trade-in's valuation using the reference returned by list_orders."""
        return await self.run_tool("explain_valuation", order_ref)


def make_session(budget, groq_client, speech_http):
    no_retry = APIConnectOptions(max_retry=0, timeout=10)
    return AgentSession(
        stt=groq.STT(model="whisper-large-v3-turbo", language="en", client=groq_client),
        llm=groq.LLM(model="openai/gpt-oss-20b", reasoning_effort="low", max_completion_tokens=128,
                     parallel_tool_calls=False, service_tier="on_demand", client=groq_client),
        tts=groq.TTS(model="canopylabs/orpheus-v1-english", voice="hannah",
                     http_session=BudgetedSpeechSession(speech_http, budget)),
        turn_handling=TurnHandlingOptions(turn_detection=inference.TurnDetector(version="v1-mini"),
                                          preemptive_generation={"enabled": False}),
        conn_options=SessionConnectOptions(stt_conn_options=no_retry, llm_conn_options=no_retry,
                                          tts_conn_options=no_retry, max_unrecoverable_errors=1),
        max_tool_steps=2,
    )


@server.rtc_session(agent_name="phoneify-aria")
async def voice_session(ctx: JobContext):
    if (os.environ.get("ARIA_ENABLED") != "true" or os.environ.get("ARIA_FREE_TIER_CONFIRMED") != "true"
            or not os.environ.get("GROQ_API_KEY")):
        ctx.shutdown(reason="Voice disabled")
        return
    try:
        metadata = json.loads(ctx.job.metadata or "{}")
        room = ctx.job.room.name
        deadline = metadata["deadline"] / 1000
        token = metadata["toolToken"]
        origin = backend_origin()
        if (metadata.get("room") != room or not room.startswith("aria-") or not isinstance(token, str)
                or not token or not 0 < deadline - time.time() <= MAX_CALL_SECONDS):
            raise ValueError("Invalid session")
    except (ValueError, KeyError, TypeError):
        logger.warning("ARIA rejected invalid session metadata")
        ctx.shutdown(reason="Invalid voice session")
        return

    async def reserve(kind, units=0):
        try:
            response = await tools_http.post(
                f"{origin}/api/aria/usage", headers={"Authorization": f"Bearer {token}"},
                json={"kind": kind, "units": units},
            )
            if response.status_code != 204:
                logger.warning("ARIA %s rejected (HTTP %d)", kind, response.status_code)
                return False
            return True
        except httpx.HTTPError as error:
            logger.warning("ARIA usage check failed (%s)", type(error).__name__)
            return False

    budget = Budget(reserve)
    transport = GroqTransport(budget)
    async with httpx.AsyncClient(transport=transport, timeout=15, follow_redirects=False) as groq_http, \
            httpx.AsyncClient(timeout=8, follow_redirects=False) as tools_http, \
            aiohttp.ClientSession(timeout=aiohttp.ClientTimeout(total=20)) as speech_http:
        groq_client = AsyncOpenAI(api_key=os.environ["GROQ_API_KEY"],
                                  base_url="https://api.groq.com/openai/v1", max_retries=0, http_client=groq_http)
        session = make_session(budget, groq_client, speech_http)
        session.on("close", lambda _: budget.finished.set())

        def provider_error(event):
            causes, status = provider_error_details(event.error)
            logger.warning("ARIA provider stopped (%s, causes=%s, HTTP=%s)",
                           type(event.error).__name__, causes, status or "unknown")
            budget.finished.set()

        session.on("error", provider_error)
        customer_identity = f"customer-{room[5:]}"

        mic_ready = asyncio.Event()

        @ctx.room.on("track_published")
        def published(track, participant):
            if participant.identity == customer_identity and track.source == rtc.TrackSource.SOURCE_MICROPHONE:
                mic_ready.set()

        @ctx.room.on("participant_disconnected")
        def participant_left(participant):
            if participant.identity == customer_identity:
                budget.finished.set()
                mic_ready.set()

        phase = "room connection"
        try:
            async with asyncio.timeout(max(0, deadline - time.time())):
                agent = Aria(build_tool_graph(tools_http, origin, token))
                async with asyncio.timeout(20):
                    # ARIA handles audio, never images or video frames.
                    await ctx.connect(auto_subscribe=AutoSubscribe.AUDIO_ONLY)
                    phase = "caller join"
                    caller = await ctx.wait_for_participant(identity=customer_identity)
                    for track in caller.track_publications.values():
                        published(track, caller)
                    phase = "microphone publication"
                    await mic_ready.wait()
                if budget.finished.is_set():
                    return
                phase = "session startup"
                async with asyncio.timeout(15):
                    await session.start(room=ctx.room, agent=agent, record=False,
                                        room_options=room_io.RoomOptions(video_input=False))
                phase = "usage activation"
                if budget.finished.is_set() or not await reserve("start"):
                    return
                phase = "conversation"
                await session.say("Hi, I'm ARIA. Ask about your orders or trade-in.", allow_interruptions=True)
                await budget.finished.wait()
        except TimeoutError:
            if phase != "conversation":
                logger.warning("ARIA %s timed out", phase)
        except Exception as error:
            logger.warning("ARIA %s failed (%s)", phase, type(error).__name__)
        finally:
            try:
                await session.aclose()
            except Exception:
                logger.warning("ARIA voice session could not close cleanly")
            await reserve("finish")
            try:
                await ctx.delete_room()
            except Exception as error:
                logger.warning("ARIA room cleanup failed (%s)", type(error).__name__)
            ctx.shutdown(reason="Voice session finished")


if __name__ == "__main__":
    if os.environ.get("RENDER") == "true" and sys.argv[1:2] == ["start"]:
        if not render_config_ready():
            raise SystemExit("ARIA worker configuration is incomplete")
        backend_origin()
    cli.run_app(server)
