import json
import threading
import unittest
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

from repoai.ai.providers import (AuthFailed, BadRequest, GeminiClient, GroqClient, RateLimited, Unavailable,
                                 parse_duration)

KEY = "SECRET-KEY-ABCDEFGH-12345"
STATE = {"mode": "ok", "last": None}


class H(BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def _send(self, code, body, headers=None):
        b = body if isinstance(body, bytes) else json.dumps(body).encode()
        self.send_response(code)
        self.send_header("Content-Length", str(len(b)))
        for k, v in (headers or {}).items():
            self.send_header(k, v)
        self.end_headers()
        self.wfile.write(b)

    def do_GET(self):
        STATE["last"] = {"path": self.path, "headers": {k.lower(): v for k, v in self.headers.items()}}
        if self.path.startswith("/v1beta/models"):
            if "pageToken=p2" in self.path:
                return self._send(200, {"models": [{"name": "models/gemma-4-31b-it", "supportedGenerationMethods": ["generateContent"], "inputTokenLimit": 262144}]})
            return self._send(200, {"models": [
                {"name": "models/gemini-3.5-flash-lite", "supportedGenerationMethods": ["generateContent"], "inputTokenLimit": 1048576},
                {"name": "models/gemini-embedding-1", "supportedGenerationMethods": ["embedContent"]}], "nextPageToken": "p2"})
        if self.path == "/openai/v1/models":
            return self._send(200, {"data": [{"id": "openai/gpt-oss-20b", "context_window": 131072}, {"id": "whisper-large-v3", "context_window": 448}]})
        self._send(404, {})

    def do_POST(self):
        n = int(self.headers.get("Content-Length", 0))
        STATE["last"] = {"path": self.path, "headers": {k.lower(): v for k, v in self.headers.items()}, "body": json.loads(self.rfile.read(n))}
        mode = STATE["mode"]
        gem = self.path.startswith("/v1beta/")
        if mode == "429_day":
            msg = "Quota exceeded for metric GenerateRequestsPerDayPerProjectPerModel-FreeTier" if gem else "Rate limit reached for requests per day (RPD): Limit 1000"
            return self._send(429, {"error": {"message": msg}}, {"retry-after": "3600"} if not gem else {})
        if mode == "429_minute":
            if gem:
                return self._send(429, {"error": {"message": "Quota exceeded for GenerateRequestsPerMinutePerProjectPerModel", "details": [{"retryDelay": "34s"}]}})
            return self._send(429, {"error": {"message": "Rate limit reached for tokens per minute (TPM)"}}, {"retry-after": "12", "x-ratelimit-remaining-tokens": "0"})
        if mode == "429_unknown":
            return self._send(429, {"error": {"message": "Too many requests"}})
        if mode == "429_echo":
            return self._send(429, {"error": {"message": "bad request from key " + self.headers.get("x-goog-api-key", self.headers.get("Authorization", ""))}})
        if mode == "503":
            return self._send(503, {"error": {"message": "This model is currently experiencing high demand."}})
        if mode == "404":
            return self._send(404, {"error": {"message": "model not found"}})
        if mode == "401":
            return self._send(401, {"error": {"message": "invalid"}})
        if mode == "badkey":
            return self._send(400, {"error": {"message": "API key not valid. Please pass a valid API key."}})
        if gem:
            return self._send(200, {"candidates": [{"content": {"parts": [{"text": "Hello "}, {"text": "world"}]}, "finishReason": "STOP"}],
                                    "usageMetadata": {"promptTokenCount": 7, "candidatesTokenCount": 2}})
        return self._send(200, {"choices": [{"message": {"content": "OK"}, "finish_reason": "stop"}],
                                "usage": {"prompt_tokens": 19, "completion_tokens": 2}},
                          {"x-ratelimit-limit-requests": "1000", "x-ratelimit-remaining-tokens": "7794", "x-other": "no"})


srv = ThreadingHTTPServer(("127.0.0.1", 0), H)
threading.Thread(target=srv.serve_forever, daemon=True).start()
BASE = f"http://127.0.0.1:{srv.server_address[1]}"


def tearDownModule():
    srv.shutdown()
    srv.server_close()


def gem():
    return GeminiClient(KEY, BASE + "/v1beta")


def groq():
    return GroqClient(KEY, BASE + "/openai/v1")


class ProviderTests(unittest.TestCase):
    def setUp(self):
        STATE["mode"] = "ok"

    def test_gemini_lists_only_text_models_and_follows_pages(self):
        ids = [m["id"] for m in gem().list_models()]
        self.assertEqual(ids, ["gemini-3.5-flash-lite", "gemma-4-31b-it"])

    def test_gemini_key_goes_in_a_header_not_the_address(self):
        gem().list_models()
        self.assertEqual(STATE["last"]["headers"].get("x-goog-api-key"), KEY)
        self.assertNotIn(KEY, STATE["last"]["path"])

    def test_gemini_generate(self):
        r = gem().generate("gemini-3.5-flash-lite", "hi", 64)
        self.assertEqual((r.text, r.prompt_tokens, r.completion_tokens, r.finish), ("Hello world", 7, 2, "STOP"))
        self.assertEqual(STATE["last"]["body"]["generationConfig"]["maxOutputTokens"], 64)

    def test_groq_generate_keeps_only_ratelimit_headers(self):
        r = groq().generate("openai/gpt-oss-20b", "hi", 64)
        self.assertEqual((r.text, r.prompt_tokens, r.completion_tokens), ("OK", 19, 2))
        self.assertEqual(r.headers, {"x-ratelimit-limit-requests": "1000", "x-ratelimit-remaining-tokens": "7794"})
        self.assertEqual(STATE["last"]["body"]["model"], "openai/gpt-oss-20b")

    def test_groq_lists_models(self):
        self.assertEqual([m["id"] for m in groq().list_models()], ["openai/gpt-oss-20b", "whisper-large-v3"])

    def test_rate_limit_scopes(self):
        for mode, client, scope, retry in (("429_day", gem(), "day", None), ("429_minute", gem(), "minute", 34.0),
                                           ("429_day", groq(), "day", 3600.0), ("429_minute", groq(), "minute", 12.0),
                                           ("429_unknown", gem(), "unknown", None)):
            STATE["mode"] = mode
            with self.assertRaises(RateLimited) as cm:
                client.generate("m", "hi", 10)
            self.assertEqual((cm.exception.scope, cm.exception.retry_after), (scope, retry), (mode, client.provider))

    def test_other_error_kinds(self):
        for mode, exc in (("503", Unavailable), ("404", BadRequest), ("401", AuthFailed), ("badkey", AuthFailed)):
            STATE["mode"] = mode
            with self.assertRaises(exc, msg=mode):
                gem().generate("m", "hi", 10)

    def test_the_key_is_redacted_in_error_text(self):
        STATE["mode"] = "429_echo"
        with self.assertRaises(RateLimited) as cm:
            gem().generate("m", "hi", 10)
        self.assertNotIn(KEY, cm.exception.excerpt)
        self.assertIn("[redacted]", cm.exception.excerpt)

    def test_hidden_characters_in_the_key_are_removed(self):
        c = GeminiClient(KEY + "\r\n", BASE + "/v1beta")
        c.list_models()
        self.assertEqual(STATE["last"]["headers"]["x-goog-api-key"], KEY)

    def test_network_failure_is_unavailable(self):
        with self.assertRaises(Unavailable):
            GeminiClient(KEY, "http://127.0.0.1:1/v1beta").generate("m", "hi", 10, timeout=2)

    def test_no_key_is_an_auth_error(self):
        with self.assertRaises(AuthFailed):
            GeminiClient("", BASE)

    def test_duration_parsing(self):
        for text, want in (("1m26.4s", 86.4), ("1.545s", 1.545), ("12", 12.0), ("2h1m", 7260.0), (None, None), ("junk", None)):
            self.assertEqual(parse_duration(text), want, text)


if __name__ == "__main__":
    unittest.main()
