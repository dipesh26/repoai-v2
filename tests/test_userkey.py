"""A visitor's own key does all the AI work, our keys are never touched, and the key is not kept."""
import json
import os
import unittest
from unittest import mock

try:
    from fastapi.testclient import TestClient
    import index
    HAVE = True
except Exception:
    HAVE = False

from repoai import userkey
from repoai.ai.providers import AuthFailed, Reply
from repoai.ai.store import MemoryStore
from tests.helpers import sample

KEY = "user-key-" + "z" * 30
HEAD = {"x-user-ai-provider": "gemini", "x-user-ai-key": KEY}
ANSWER = "## What it is\nA sample.\n"


def our_keys(*a, **k):
    raise AssertionError("our keys must not be used")


class Headers(unittest.TestCase):
    def test_small_and_large_models_are_split(self):
        groq = userkey.from_headers(dict(HEAD, **{"x-user-ai-provider": "groq"}))
        self.assertEqual(groq.chains["summary"][0][1], "openai/gpt-oss-20b")
        self.assertEqual(groq.chains["report"][0][1], "openai/gpt-oss-120b")
        gemini = userkey.from_headers(HEAD)
        self.assertEqual(gemini.chains["summary"][0][1], "gemini-3.5-flash-lite")

    def test_router_uses_only_the_given_provider(self):
        self.assertIsNone(userkey.from_headers({}))
        router = userkey.from_headers(dict(HEAD, **{"x-user-ai-model": "my-model"}))
        self.assertEqual(list(router.clients), ["gemini"])
        self.assertEqual(router.chains["chat"][0], ("gemini", "gemini-3.5-flash-lite"))
        self.assertIn(("gemini", "my-model"), router.chains["report"])
        self.assertEqual(userkey.from_headers(dict(HEAD, **{"x-user-ai-provider": "openai"})).clients["openai"].tokens_field,
                         "max_completion_tokens")
        for bad in (dict(HEAD, **{"x-user-ai-provider": "other"}), dict(HEAD, **{"x-user-ai-key": "short"}),
                    {"x-user-ai-key": KEY}):
            with self.assertRaises(userkey.BadUserKey):
                userkey.from_headers(bad)


@unittest.skipUnless(HAVE, "fastapi and httpx are not installed")
class Api(unittest.TestCase):
    def setUp(self):
        self.client = TestClient(index.app)
        os.environ.pop("DEV_ACCESS_KEY", None)
        self.store = MemoryStore()
        for p in (mock.patch.object(index, "_store", self.store), mock.patch.object(index, "make_router", our_keys)):
            p.start()
            self.addCleanup(p.stop)
        self.used = []

    def events(self, r):
        return [json.loads(x) for x in r.text.splitlines() if x]

    def generate(self, client, model, prompt, max_tokens, temperature=0.2, timeout=60):
        self.used.append(client.key)
        if "Explain the software project" in prompt:
            return Reply(ANSWER, "gemini", model)
        return Reply('{"summary":"Does a thing.","role":"other","key_names":[]}', "gemini", model)

    def test_analysis_uses_the_user_key_and_keeps_nothing_of_it(self):
        from repoai.ai.providers import GeminiClient
        with sample(), mock.patch.object(GeminiClient, "generate", lambda c, *a, **k: self.generate(c, *a, **k)):
            r = self.client.post("/api/repos/analyze", json={"url": "o/r"}, headers=HEAD)
            events = self.events(r)
        insights = next(e for e in events if e["event"] == "insights")["insights"]
        self.assertEqual(insights["summary"][0]["title"], "What it is")
        self.assertEqual(set(self.used), {KEY})
        stored = json.dumps({k: str(v) for k, v in self.store.d.items()})
        self.assertNotIn(KEY, stored)
        self.assertNotIn(KEY, r.text)
        from repoai import gate
        from tests.helpers import SHA
        self.assertNotIn("insights", gate.load(self.store, "o/r", SHA) or {})

    def test_rejected_key_says_so_and_never_falls_back(self):
        from repoai.ai.providers import GeminiClient

        def refuse(*a, **k):
            raise AuthFailed("no")

        with mock.patch.object(GeminiClient, "generate", refuse), mock.patch.object(GeminiClient, "stream", refuse):
            r = self.client.post("/api/chat/local", headers=HEAD,
                                 json={"message": "what is it", "files": [{"path": "a.py", "content": "x = 1"}]})
            summary = self.client.post("/api/summary/local", headers=HEAD,
                                       json={"name": "d", "paths": [], "files": [{"path": "a.py", "content": "x = 1"}]})
        self.assertEqual(self.events(r)[-1]["code"], "bad_user_key")
        self.assertEqual((summary.status_code, summary.json()["error"]), (400, "bad_user_key"))

    def test_unusable_key_is_refused_up_front(self):
        r = self.client.post("/api/repos/analyze", json={"url": "o/r"},
                             headers={"x-user-ai-provider": "gemini", "x-user-ai-key": "short"})
        self.assertEqual((r.status_code, r.json()["error"]), (400, "bad_user_key"))
        self.assertEqual(self.store.d, {})

    def test_browser_may_send_the_headers(self):
        r = self.client.options("/api/chat", headers={"Origin": "http://localhost:8080", "Access-Control-Request-Method": "POST",
                                                      "Access-Control-Request-Headers": "x-user-ai-key"})
        self.assertIn("x-user-ai-key", r.headers["access-control-allow-headers"])
