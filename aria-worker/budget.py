import asyncio
import io
import json
import logging
import wave
from contextlib import asynccontextmanager
from email import policy
from email.parser import BytesParser

import httpx
import tiktoken

ENCODING = tiktoken.get_encoding("o200k_base")
LOGGER = logging.getLogger("phoneify.aria")


class VoiceBudgetExceeded(ValueError):
    """A local voice usage limit prevented a provider request."""


SPEECH_ERROR_CODES = frozenset({
    "authentication_error", "invalid_api_key", "invalid_request_error", "model_not_found",
    "model_permission_blocked_org", "model_permission_blocked_project", "model_terms_required",
    "rate_limit_exceeded", "insufficient_quota", "server_error",
})


async def speech_error_code(response):
    try:
        body = bytearray()
        while len(body) <= 4096:
            chunk = await response.content.read(4097 - len(body))
            if not chunk:
                break
            body.extend(chunk)
        if len(body) > 4096:
            return "unknown"
        error = json.loads(body).get("error", {})
        if isinstance(error, dict):
            for value in (error.get("code"), error.get("type")):
                if isinstance(value, str) and value in SPEECH_ERROR_CODES:
                    return value
    except Exception:
        pass  # Diagnostics must not hide the original provider error.
    return "unknown"


class Budget:
    """Conservative per-call limits. All Groq requests pass through these gates."""

    def __init__(self, reserve=None):
        self.reserve = reserve
        self.requests = {"stt": 0, "llm": 0, "tts": 0}
        self.audio_seconds = 0.0
        self.tokens = 0
        self.speech_bytes = 0
        self.finished = asyncio.Event()

    def deny(self):
        self.finished.set()
        raise VoiceBudgetExceeded("Voice usage limit reached")

    async def check(self, kind, units):
        if self.finished.is_set() or (self.reserve and not await self.reserve(kind, units)):
            self.deny()

    def stt(self, seconds):
        if seconds <= 0 or self.requests["stt"] >= 5 or self.audio_seconds + seconds > 60:
            self.deny()
        self.requests["stt"] += 1
        self.audio_seconds += seconds

    def llm(self, body):
        # Reserve 128 output tokens and 64 template tokens per request.
        size = len(ENCODING.encode_ordinary(body.decode())) + 128 + 64
        if self.requests["llm"] >= 5 or self.tokens + size > 6800:
            self.deny()
        self.requests["llm"] += 1
        self.tokens += size
        return size

    def tts(self, text):
        # One UTF-8 byte per token is a conservative estimate for English text.
        size = len(text.encode("utf-8"))
        if not size or size > 200 or self.requests["tts"] >= 4 or self.speech_bytes + size > 300:
            self.deny()
        self.requests["tts"] += 1
        self.speech_bytes += size
        return size


def multipart_parts(content_type, body):
    if len(body) > 8_000_000:
        raise ValueError("Audio is too large")
    message = BytesParser(policy=policy.default).parsebytes(
        b"Content-Type: " + content_type.encode("ascii") + b"\r\nMIME-Version: 1.0\r\n\r\n" + body
    )
    return {part.get_param("name", header="content-disposition"): part.get_payload(decode=True)
            for part in message.iter_parts()}


def wav_seconds(parts):
    if not parts.get("file"):
        raise ValueError("Missing audio")
    with wave.open(io.BytesIO(parts["file"])) as audio:
        return audio.getnframes() / audio.getframerate()


class GroqTransport(httpx.AsyncBaseTransport):
    def __init__(self, budget, transport=None):
        self.budget = budget
        self.transport = transport or httpx.AsyncHTTPTransport(retries=0)

    async def handle_async_request(self, request):
        try:
            # LiveKit probes the model list to warm the connection. No inference is needed.
            if request.method == "GET" and request.url == httpx.URL("https://api.groq.com/openai/v1/models"):
                return httpx.Response(200, json={"object": "list", "data": []})
            body = await request.aread()
            if (request.url.scheme != "https" or request.url.host != "api.groq.com"
                    or request.url.port not in (None, 443) or request.method != "POST"):
                self.budget.deny()
            if request.url.path == "/openai/v1/audio/transcriptions":
                parts = multipart_parts(request.headers.get("content-type", ""), body)
                if parts.get("model") != b"whisper-large-v3-turbo":
                    self.budget.deny()
                self.budget.stt(wav_seconds(parts))
                await self.budget.check("stt", 1)
            elif request.url.path == "/openai/v1/chat/completions":
                payload = json.loads(body)
                if (not isinstance(payload, dict) or payload.get("model") != "openai/gpt-oss-20b"
                        or payload.get("max_completion_tokens") != 128 or payload.get("reasoning_effort") != "low"
                        or payload.get("service_tier") != "on_demand"):
                    self.budget.deny()
                await self.budget.check("llm", self.budget.llm(body))
            else:
                self.budget.deny()
        except (ValueError, wave.Error, EOFError):
            self.budget.finished.set()
            raise httpx.TransportError("Voice usage limit reached", request=request) from None
        return await self.transport.handle_async_request(request)

    async def aclose(self):
        await self.transport.aclose()


class BudgetedSpeechSession:
    def __init__(self, session, budget):
        self.session = session
        self.budget = budget

    @asynccontextmanager
    async def post(self, url, **kwargs):
        payload = kwargs.get("json", {})
        if (url != "https://api.groq.com/openai/v1/audio/speech" or payload.get("model") != "canopylabs/orpheus-v1-english"
                or payload.get("voice") != "hannah" or not isinstance(payload.get("input"), str)):
            self.budget.deny()
        await self.budget.check("tts", self.budget.tts(payload["input"]))
        kwargs["allow_redirects"] = False
        async with self.session.post(url, **kwargs) as response:
            if response.status >= 400:
                code = await speech_error_code(response)
                LOGGER.warning("Groq speech rejected request (HTTP %d, code=%s)", response.status, code)
            yield response
