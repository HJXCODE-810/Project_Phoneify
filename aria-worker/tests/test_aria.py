import os
import time
from types import SimpleNamespace
from unittest.mock import AsyncMock, Mock, patch
import io
import json
import sys
import unittest
import wave
from pathlib import Path
from contextlib import asynccontextmanager

import httpx

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from budget import Budget, BudgetedSpeechSession, GroqTransport, VoiceBudgetExceeded, multipart_parts, wav_seconds
from tools import build_tool_graph, valid_id


class BudgetTests(unittest.IsolatedAsyncioTestCase):
    async def test_provider_error_details_exclude_messages(self):
        from livekit.agents import APIConnectionError, APIStatusError
        from livekit.agents.tts import TTSError

        with patch("dotenv.load_dotenv"):
            import agent

        status_error = APIStatusError("private provider message", status_code=429, body={"secret": "private"})
        event_error = TTSError(timestamp=0, label="synthetic", error=status_error, recoverable=False)
        details, status = agent.provider_error_details(event_error)
        self.assertEqual((details, status), ("APIStatusError", 429))
        self.assertNotIn("private", details)

        connection_error = APIConnectionError()
        connection_error.__cause__ = VoiceBudgetExceeded("private data")
        event_error = TTSError(timestamp=0, label="synthetic", error=connection_error, recoverable=False)
        self.assertEqual(agent.provider_error_details(event_error),
                         ("APIConnectionError -> VoiceBudgetExceeded", None))
        connection_error.__cause__ = connection_error
        self.assertEqual(agent.provider_error_details(event_error), ("APIConnectionError", None))

    async def test_render_requires_worker_configuration(self):
        with patch("dotenv.load_dotenv"):
            import agent
        env = dict(ARIA_ENABLED="true", ARIA_FREE_TIER_CONFIRMED="true", LIVEKIT_URL="synthetic",
                   LIVEKIT_API_KEY="synthetic", LIVEKIT_API_SECRET="synthetic", GROQ_API_KEY="synthetic",
                   ARIA_BACKEND_URL="https://api.example.test")
        with patch.dict(os.environ, env, clear=True):
            self.assertTrue(agent.render_config_ready())
            del os.environ["GROQ_API_KEY"]
            self.assertFalse(agent.render_config_ready())

    async def test_limits_reject_before_network(self):
        budget = Budget()
        called = []

        async def handler(request):
            called.append(request.url.path)
            return httpx.Response(200, json={})

        transport = GroqTransport(budget, httpx.MockTransport(handler))
        async with httpx.AsyncClient(transport=transport) as client:
            payload = {"model": "openai/gpt-oss-20b", "max_completion_tokens": 128,
                       "reasoning_effort": "low", "service_tier": "on_demand", "padding": ""}
            await client.get("https://api.groq.com/openai/v1/models")
            self.assertFalse(budget.finished.is_set())
            for size in [1547, 2510, 2901]:
                payload["padding"] = "order " * (size // 6)
                await client.post("https://api.groq.com/openai/v1/chat/completions", json=payload)
            payload["padding"] = "order " * 7000
            with self.assertRaises(httpx.TransportError):
                await client.post("https://api.groq.com/openai/v1/chat/completions", json=payload)
        self.assertEqual(len(called), 3)
        self.assertTrue(budget.finished.is_set())

    async def test_audio_and_speech_limits(self):
        data = io.BytesIO()
        with wave.open(data, "wb") as audio:
            audio.setnchannels(1)
            audio.setsampwidth(2)
            audio.setframerate(16000)
            audio.writeframes(b"\x00\x00" * 16000)
        request = httpx.Request("POST", "https://api.groq.com/openai/v1/audio/transcriptions",
                                files={"file": ("file.wav", data.getvalue(), "audio/wav")})
        self.assertEqual(wav_seconds(multipart_parts(request.headers["content-type"], request.read())), 1)
        budget = Budget()
        budget.stt(60)
        with self.assertRaises(ValueError):
            budget.stt(0.1)
        speech = Budget()
        speech.tts("a" * 200)
        speech.tts("b" * 100)
        with self.assertRaises(ValueError):
            speech.tts("c")

    async def test_graph_validates_before_contacting_backend(self):
        calls = []

        def handler(request):
            calls.append(request.url.path)
            return httpx.Response(200, json={"orders": []})

        async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
            run = build_tool_graph(client, "http://localhost:4000", "test-token")
            self.assertIn("Invalid request", await run("order_status", "x" * 100000))
            self.assertIn("orders", await run("list_orders"))
        self.assertEqual(calls, ["/api/aria/tools"])
        self.assertFalse(valid_id({"$ne": None}))

    async def test_graph_only_shares_allowlisted_fields_and_uses_local_references(self):
        order_id = "0123456789abcdef01234567"
        order = {"orderId": order_id, "type": "trade-in", "status": "assigned", "model": "iPhone", "storage": "128 GB",
                 "createdAt": "2026-01-01", "email": "private@example.test", "imei": "private-id"}
        requests = []

        def handler(request):
            body = json.loads(request.content)
            requests.append(body)
            if body["action"] == "list_orders":
                return httpx.Response(200, json={"orders": [order]})
            return httpx.Response(200, json={"order": order, "valuation": {
                "initial": 10000, "approved": 0, "internalNote": "private-note",
                "changes": [{"question": "Screen", "before": ["Good"], "after": ["Broken"],
                             "deductionChange": 1000, "private": "private-change"}],
            }})

        async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
            run = build_tool_graph(client, "http://localhost:4000", "test-token")
            listed = await run("list_orders")
            self.assertIn('"orderRef":"order-1"', listed)
            self.assertEqual(json.loads(listed)["orders"][0]["storage"], "128 GB")
            self.assertNotIn(order_id, listed)
            self.assertNotIn("private", listed)
            self.assertIn("Invalid request", await run("order_status", order_id))
            self.assertIn("Invalid request", await run("order_status", "order-2"))
            valuation = await run("explain_valuation", "order-1")
            self.assertNotIn(order_id, valuation)
            self.assertNotIn("private", valuation)
            self.assertEqual(json.loads(valuation)["valuation"]["approved"], 0)
        self.assertEqual(requests, [{"action": "list_orders", "orderId": None},
                                    {"action": "explain_valuation", "orderId": order_id}])

    async def test_sdk_requests_use_only_allowed_models(self):
        from livekit import rtc
        from livekit.agents import llm
        from livekit.plugins import groq
        from openai import AsyncOpenAI

        budget = Budget()

        async def handler(request):
            if request.url.path.endswith("transcriptions"):
                return httpx.Response(200, json={"text": "synthetic"})
            chunk = {"id": "synthetic", "object": "chat.completion.chunk", "created": 1,
                     "model": "openai/gpt-oss-20b", "choices": [{"index": 0, "delta": {"content": "Hello"}, "finish_reason": "stop"}]}
            return httpx.Response(200, headers={"content-type": "text/event-stream"},
                                  content=("data: " + json.dumps(chunk) + "\n\ndata: [DONE]\n\n").encode())

        async with httpx.AsyncClient(transport=GroqTransport(budget, httpx.MockTransport(handler))) as http:
            client = AsyncOpenAI(api_key="synthetic", base_url="https://api.groq.com/openai/v1", max_retries=0, http_client=http)
            stt = groq.STT(model="whisper-large-v3-turbo", api_key="synthetic", client=client)
            frame = rtc.AudioFrame(data=b"\x00\x00" * 16000, sample_rate=16000, num_channels=1, samples_per_channel=16000)
            await stt.recognize(frame)
            model = groq.LLM(model="openai/gpt-oss-20b", reasoning_effort="low", max_completion_tokens=128,
                             parallel_tool_calls=False, service_tier="on_demand", api_key="synthetic", client=client)
            await model._prewarm_impl()
            self.assertFalse(budget.finished.is_set())
            context = llm.ChatContext()
            context.add_message(role="user", content="Synthetic test")
            async with model.chat(chat_ctx=context) as stream:
                async for _ in stream:
                    pass
        self.assertEqual(budget.requests, {"stt": 1, "llm": 1, "tts": 0})

    async def test_caller_start_and_cleanup(self):
        with patch("dotenv.load_dotenv"):
            import agent

        identity = "customer-demo"
        mic = SimpleNamespace(source=agent.rtc.TrackSource.SOURCE_MICROPHONE)
        caller = SimpleNamespace(identity=identity, track_publications={"mic": mic})
        metadata = {"room": "aria-demo", "toolToken": "synthetic", "deadline": (time.time() + 119) * 1000}
        ctx = Mock(job=SimpleNamespace(metadata=json.dumps(metadata), room=SimpleNamespace(name="aria-demo")))
        ctx.connect = AsyncMock()
        ctx.wait_for_participant = AsyncMock(return_value=caller)
        ctx.delete_room = AsyncMock()
        events = {}
        ctx.room.on.side_effect = lambda name: lambda fn: events.setdefault(name, fn)
        session = Mock(start=AsyncMock(), aclose=AsyncMock())
        session.say = AsyncMock(side_effect=lambda *args, **kwargs: events["participant_disconnected"](caller))
        env = dict(ARIA_ENABLED="true", ARIA_FREE_TIER_CONFIRMED="true", GROQ_API_KEY="synthetic",
                   ARIA_BACKEND_URL="http://localhost:4000")
        with patch.dict(os.environ, env), patch.object(agent, "make_session", return_value=session), \
                patch.object(httpx.AsyncClient, "post", return_value=httpx.Response(204)) as post:
            await agent.voice_session(ctx)
            self.assertEqual([call.kwargs["json"]["kind"] for call in post.await_args_list], ["start", "finish"])
            ctx.connect.assert_awaited_once_with(auto_subscribe=agent.AutoSubscribe.AUDIO_ONLY)
            session.start.assert_awaited_once()
            self.assertIs(session.start.await_args.kwargs["room_options"].video_input, False)
            session.aclose.assert_awaited_once()
            ctx.delete_room.assert_awaited_once()
            post.reset_mock()
            ctx.connect.side_effect = TimeoutError
            with self.assertLogs("phoneify.aria", level="WARNING") as logs:
                await agent.voice_session(ctx)
            self.assertIn("room connection timed out", logs.output[0])
            self.assertEqual([call.kwargs["json"]["kind"] for call in post.await_args_list], ["finish"])
            post.reset_mock()
            ctx.connect.reset_mock()
            metadata["deadline"] = (time.time() + 121) * 1000
            ctx.job.metadata = json.dumps(metadata)
            await agent.voice_session(ctx)
            ctx.connect.assert_not_awaited()
            post.assert_not_awaited()

    async def test_speech_gate_rejects_other_models(self):
        class FakeSpeech:
            @asynccontextmanager
            async def post(self, url, **kwargs):
                yield SimpleNamespace(status=200)

        budget = Budget()
        speech = BudgetedSpeechSession(FakeSpeech(), budget)
        url = "https://api.groq.com/openai/v1/audio/speech"
        async with speech.post(url, json={"model": "canopylabs/orpheus-v1-english", "voice": "hannah", "input": "Hello"}):
            pass
        with self.assertRaises(ValueError):
            async with speech.post(url, json={"model": "other", "voice": "hannah", "input": "Hello"}):
                pass
        self.assertEqual(budget.requests["tts"], 1)

    async def test_speech_errors_log_only_known_codes(self):
        class FakeSpeech:
            @asynccontextmanager
            async def post(self, url, **kwargs):
                content = json.dumps({"error": {"code": "model_terms_required", "message": "private data"}}).encode()
                yield SimpleNamespace(status=400, content=SimpleNamespace(read=AsyncMock(side_effect=[content, b""])))

        speech = BudgetedSpeechSession(FakeSpeech(), Budget())
        with self.assertLogs("phoneify.aria", level="WARNING") as logs:
            async with speech.post("https://api.groq.com/openai/v1/audio/speech", json={
                "model": "canopylabs/orpheus-v1-english", "voice": "hannah", "input": "Hello",
            }):
                pass
        self.assertIn("HTTP 400, code=model_terms_required", logs.output[0])
        self.assertNotIn("private data", logs.output[0])


if __name__ == "__main__":
    unittest.main()
