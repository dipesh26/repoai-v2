"""Clients for Gemini and Groq: one call, one answer, errors sorted into a few kinds the router understands."""
import json
import os
import re
import time
import urllib.error
import urllib.parse
import urllib.request
from dataclasses import dataclass, field


def clean_key(value):
    """Keep only visible ASCII. A pasted key can carry a hidden line break."""
    return re.sub(r"[^\x21-\x7E]", "", value or "")


class AIError(Exception):
    def __init__(self, message, excerpt=""):
        super().__init__(message)
        self.message, self.excerpt = message, excerpt


class RateLimited(AIError):
    def __init__(self, scope, retry_after=None, excerpt=""):
        super().__init__(f"rate limited ({scope})", excerpt)
        self.scope, self.retry_after = scope, retry_after      # scope: minute, day or unknown


class Unavailable(AIError):
    """Server error, overload (503) or network trouble."""


class BadRequest(AIError):
    """The model id or request was refused (400 or 404). Retrying will not help."""


class AuthFailed(AIError):
    """The key was refused. Every model of that provider will fail the same way."""


@dataclass
class Reply:
    text: str
    provider: str
    model: str
    prompt_tokens: int = 0
    completion_tokens: int = 0
    seconds: float = 0.0
    finish: str = ""
    headers: dict = field(default_factory=dict)
    chunks: object = None            # set for a streamed reply: yields pieces of text as they arrive


def parse_duration(text):
    """'1m26.4s' or '1.545s' or '12' to seconds."""
    if text is None:
        return None
    m = re.fullmatch(r"\s*(?:(\d+(?:\.\d+)?)h)?\s*(?:(\d+(?:\.\d+)?)m(?!s))?\s*(?:(\d+(?:\.\d+)?)s)?\s*", str(text))
    if m and any(m.groups()):
        h, mi, s = (float(x) if x else 0.0 for x in m.groups())
        return h * 3600 + mi * 60 + s
    try:
        return float(text)
    except ValueError:
        return None


def _send(req, timeout):
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            return r.status, {k.lower(): v for k, v in r.headers.items()}, r.read().decode("utf-8", "replace")
    except urllib.error.HTTPError as e:
        body = e.read().decode("utf-8", "replace")
        headers = {k.lower(): v for k, v in e.headers.items()}
        e.close()
        return e.code, headers, body
    except (urllib.error.URLError, TimeoutError, ConnectionError, OSError) as e:
        raise Unavailable(f"network: {type(e).__name__}")


class Client:
    provider = ""

    def __init__(self, key, base=None):
        self.key = clean_key(key)
        if not self.key:
            raise AuthFailed("no API key is set")
        self.base = base

    def _redact(self, text):
        return text.replace(self.key, "[redacted]") if len(self.key) >= 8 else text

    def _headers(self):
        raise NotImplementedError

    def _get(self, path, timeout=30):
        req = urllib.request.Request(self.base + path, headers={"User-Agent": "repoai-v2", **self._headers()})
        status, headers, body = _send(req, timeout)
        if status != 200:
            raise self.classify(status, headers, body)
        return json.loads(body)

    def _post(self, path, body, timeout):
        req = urllib.request.Request(self.base + path, data=json.dumps(body).encode(), method="POST",
                                     headers={"Content-Type": "application/json", "User-Agent": "repoai-v2", **self._headers()})
        return _send(req, timeout)

    def _open_stream(self, path, body, timeout):
        """Send a request for a streamed answer. Errors raise here, before any text, so the router can fall back."""
        req = urllib.request.Request(self.base + path, data=json.dumps(body).encode(), method="POST",
                                     headers={"Content-Type": "application/json", "User-Agent": "repoai-v2", **self._headers()})
        try:
            return urllib.request.urlopen(req, timeout=timeout)
        except urllib.error.HTTPError as e:
            text = e.read().decode("utf-8", "replace")
            headers = {k.lower(): v for k, v in e.headers.items()}
            e.close()
            raise self.classify(e.code, headers, text)
        except (urllib.error.URLError, TimeoutError, ConnectionError, OSError) as e:
            raise Unavailable(f"network: {type(e).__name__}")

    @staticmethod
    def _events(response):
        """The JSON payloads of a server-sent event stream."""
        try:
            with response:
                for raw in response:
                    line = raw.decode("utf-8", "replace").strip()
                    if line.startswith("data:") and line[5:].strip() != "[DONE]":
                        yield json.loads(line[5:])
        except (TimeoutError, ConnectionError, OSError, ValueError) as e:
            raise Unavailable(f"stream: {type(e).__name__}")

    def classify(self, status, headers, body):
        low = body.lower()
        excerpt = self._redact(body)[:300]
        if status == 429:
            retry = None
            if headers.get("retry-after"):
                retry = parse_duration(headers["retry-after"])
            m = re.search(r'"retrydelay"\s*:\s*"([\d.]+)s"', low)
            if retry is None and m:
                retry = float(m.group(1))
            if retry is None:
                retry = parse_duration(headers.get("x-ratelimit-reset-tokens"))
            if any(k in low for k in ("perday", "per day", "daily", " rpd", " tpd", "requests per day", "tokens per day")):
                scope = "day"
            elif any(k in low for k in ("perminute", "per minute", " rpm", " tpm", "requests per minute", "tokens per minute")):
                scope = "minute"
            else:
                scope = "unknown"
            return RateLimited(scope, retry, excerpt)
        if status in (401, 403) or (status == 400 and "api key" in low):
            return AuthFailed(f"HTTP {status}: key refused", excerpt)
        if status in (400, 404):
            return BadRequest(f"HTTP {status}", excerpt)
        return Unavailable(f"HTTP {status}", excerpt)


class GeminiClient(Client):
    provider = "gemini"

    def __init__(self, key, base=None):
        super().__init__(key, base or os.environ.get("REPOAI_GEMINI_BASE", "https://generativelanguage.googleapis.com/v1beta"))

    def _headers(self):
        return {"x-goog-api-key": self.key}

    def list_models(self):
        out, token = [], None
        while True:
            data = self._get("/models?pageSize=1000" + (f"&pageToken={urllib.parse.quote(token)}" if token else ""))
            for m in data.get("models", []):
                if "generateContent" in m.get("supportedGenerationMethods", []):
                    out.append({"id": m["name"].replace("models/", "", 1), "context": m.get("inputTokenLimit")})
            token = data.get("nextPageToken")
            if not token:
                return out

    def generate(self, model, prompt, max_tokens, temperature=0.2, timeout=60):
        body = {"contents": [{"parts": [{"text": prompt}]}],
                "generationConfig": {"maxOutputTokens": max_tokens, "temperature": temperature}}
        t = time.perf_counter()
        status, headers, text = self._post(f"/models/{urllib.parse.quote(model, safe='-._')}:generateContent", body, timeout)
        secs = round(time.perf_counter() - t, 3)
        if status != 200:
            raise self.classify(status, headers, text)
        js = json.loads(text)
        cand = (js.get("candidates") or [{}])[0]
        parts = (cand.get("content") or {}).get("parts") or []
        usage = js.get("usageMetadata", {})
        return Reply("".join(p.get("text", "") for p in parts), "gemini", model,
                     usage.get("promptTokenCount", 0), usage.get("candidatesTokenCount", 0), secs,
                     cand.get("finishReason", ""), {})


    def stream(self, model, prompt, max_tokens, temperature=0.2, timeout=60):
        body = {"contents": [{"parts": [{"text": prompt}]}],
                "generationConfig": {"maxOutputTokens": max_tokens, "temperature": temperature}}
        response = self._open_stream(f"/models/{urllib.parse.quote(model, safe='-._')}:streamGenerateContent?alt=sse",
                                     body, timeout)
        reply = Reply("", "gemini", model)

        def chunks():
            for js in self._events(response):
                usage = js.get("usageMetadata", {})
                reply.prompt_tokens = usage.get("promptTokenCount", reply.prompt_tokens)
                reply.completion_tokens = usage.get("candidatesTokenCount", reply.completion_tokens)
                cand = (js.get("candidates") or [{}])[0]
                text = "".join(p.get("text", "") for p in (cand.get("content") or {}).get("parts") or []
                               if not p.get("thought"))
                if text:
                    yield text
        reply.chunks = chunks()
        return reply


class GroqClient(Client):
    provider = "groq"
    tokens_field = "max_tokens"

    def __init__(self, key, base=None):
        super().__init__(key, base or os.environ.get("REPOAI_GROQ_BASE", "https://api.groq.com/openai/v1"))

    def _headers(self):
        return {"Authorization": "Bearer " + self.key}

    def list_models(self):
        return [{"id": m["id"], "context": m.get("context_window")} for m in self._get("/models").get("data", [])]

    def generate(self, model, prompt, max_tokens, temperature=0.2, timeout=60):
        body = {"model": model, "messages": [{"role": "user", "content": prompt}],
                self.tokens_field: max_tokens, "temperature": temperature}
        t = time.perf_counter()
        status, headers, text = self._post("/chat/completions", body, timeout)
        secs = round(time.perf_counter() - t, 3)
        if status != 200:
            raise self.classify(status, headers, text)
        js = json.loads(text)
        choice = (js.get("choices") or [{}])[0]
        usage = js.get("usage", {})
        keep = {k: v for k, v in headers.items() if k.startswith("x-ratelimit")}
        return Reply(((choice.get("message") or {}).get("content") or ""), self.provider, model,
                     usage.get("prompt_tokens", 0), usage.get("completion_tokens", 0), secs,
                     choice.get("finish_reason", ""), keep)

    def stream(self, model, prompt, max_tokens, temperature=0.2, timeout=60):
        body = {"model": model, "messages": [{"role": "user", "content": prompt}],
                self.tokens_field: max_tokens, "temperature": temperature, "stream": True}
        response = self._open_stream("/chat/completions", body, timeout)
        keep = {k.lower(): v for k, v in response.headers.items() if k.lower().startswith("x-ratelimit")}
        reply = Reply("", self.provider, model, headers=keep)

        def chunks():
            for js in self._events(response):
                usage = (js.get("x_groq") or {}).get("usage") or js.get("usage") or {}
                reply.prompt_tokens = usage.get("prompt_tokens", reply.prompt_tokens)
                reply.completion_tokens = usage.get("completion_tokens", reply.completion_tokens)
                text = ((js.get("choices") or [{}])[0].get("delta") or {}).get("content")
                if text:
                    yield text
        reply.chunks = chunks()
        return reply
