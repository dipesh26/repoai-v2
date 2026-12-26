"""API tests. They need fastapi and httpx (pip install -r requirements-dev.txt) and skip otherwise."""
import json
import os
import unittest

try:
    from fastapi.testclient import TestClient
    import index
    HAVE = True
except Exception:  # fastapi or httpx not installed
    HAVE = False

from unittest import mock

from repoai.ai.providers import Unavailable
from repoai.ai.router import Router
from repoai.ai.store import MemoryStore
from tests.helpers import SHA, sample


@unittest.skipUnless(HAVE, "fastapi and httpx are not installed")
class ApiTests(unittest.TestCase):
    def setUp(self):
        self.client = TestClient(index.app)
        os.environ.pop("DEV_ACCESS_KEY", None)

    def tearDown(self):
        os.environ.pop("DEV_ACCESS_KEY", None)

    def test_home_and_static(self):
        self.assertEqual(self.client.get("/").status_code, 200)
        self.assertEqual(self.client.get("/static/app.js").status_code, 200)
        self.assertEqual(self.client.get("/static/secret.txt").status_code, 404)

    def test_health(self):
        h = self.client.get("/api/health").json()
        self.assertTrue(h["ok"])
        self.assertIn("parsers", h["extractor"])

    def test_validation(self):
        self.assertEqual(self.client.get("/api/analyze?repo=../etc").status_code, 400)
        self.assertEqual(self.client.get("/api/analyze?repo=o/r&ref=../x").status_code, 400)

    def test_access_key(self):
        os.environ["DEV_ACCESS_KEY"] = "secret123\r\n"
        self.assertEqual(self.client.get("/api/analyze?repo=o/r").status_code, 401)
        self.assertEqual(self.client.get("/api/analyze?repo=o/r", headers={"x-access-key": "wrong"}).status_code, 401)
        with sample() as m:
            r = self.client.get("/api/analyze?repo=o/r", headers={"x-access-key": "secret123"})
        self.assertEqual(r.status_code, 200)

    def test_streaming_analysis(self):
        with sample() as m:
            r = self.client.get("/api/analyze?repo=o/r")
        events = [json.loads(line) for line in r.text.splitlines() if line.strip()]
        kinds = [e["event"] for e in events]
        self.assertIn("result", kinds)
        self.assertEqual(kinds[-1], "served")
        self.assertEqual(next(e for e in events if e["event"] == "result")["result"]["commit"], SHA)

    def test_models_endpoint_without_keys(self):
        old = {k: os.environ.pop(k, None) for k in ("GEMINI_API_KEY", "GROQ_API_KEY")}
        try:
            self.assertEqual(self.client.get("/api/models").json()["keys"], [])
        finally:
            for k, v in old.items():
                if v is not None:
                    os.environ[k] = v

    def test_structure_is_delivered_even_when_the_ai_stage_fails(self):
        class Down:
            provider = "gemini"

            def generate(self, *a, **k):
                raise Unavailable("HTTP 503")

        router = Router({"gemini": Down()}, {"summary": [("gemini", "M")], "overview": [("gemini", "M")]}, {}, MemoryStore(),
                        sleep=lambda s: None)
        with sample() as m, mock.patch.object(index, "make_router", return_value=router):
            r = self.client.get("/api/analyze?repo=o/r")
        kinds = [json.loads(line)["event"] for line in r.text.splitlines() if line.strip()]
        self.assertIn("result", kinds)
        self.assertIn("ai", kinds)
        self.assertEqual(kinds[-2:], ["done", "served"])

    def test_ai_can_be_switched_off(self):
        with sample() as m, mock.patch.object(index, "make_router", side_effect=AssertionError("must not be called")):
            r = self.client.get("/api/analyze?repo=o/r&ai=0")
        kinds = [json.loads(line)["event"] for line in r.text.splitlines() if line.strip()]
        self.assertNotIn("ai", kinds)

    def test_repos_analyze_endpoint(self):
        with sample() as m:
            r = self.client.post("/api/repos/analyze", json={"url": "https://github.com/o/r", "ai": False})
        events = [json.loads(line) for line in r.text.splitlines() if line.strip()]
        kinds = [e["event"] for e in events]
        self.assertEqual(r.status_code, 200)
        self.assertEqual(kinds[0], "stage")
        self.assertEqual(events[0]["stage"], "resolving_commit")
        self.assertIn("repo", kinds)
        self.assertEqual(kinds[-1], "done")
        self.assertEqual(next(e for e in events if e["event"] == "repo")["repo"]["commitSha"], SHA)

    def test_repos_analyze_rejects_bad_input_and_checks_the_key(self):
        self.assertEqual(self.client.post("/api/repos/analyze", json={"url": "https://gitlab.com/o/r"}).status_code, 400)
        self.assertEqual(self.client.post("/api/repos/analyze", json={}).status_code, 422)
        os.environ["DEV_ACCESS_KEY"] = "k123"
        self.assertEqual(self.client.post("/api/repos/analyze", json={"url": "o/r"}).status_code, 401)

    def test_cors_allows_only_listed_origins(self):
        ok = self.client.options("/api/repos/analyze", headers={"Origin": "http://localhost:8080",
                                 "Access-Control-Request-Method": "POST", "Access-Control-Request-Headers": "content-type,authorization"})
        self.assertEqual(ok.status_code, 200)
        self.assertEqual(ok.headers.get("access-control-allow-origin"), "http://localhost:8080")
        bad = self.client.options("/api/repos/analyze", headers={"Origin": "https://evil.example",
                                  "Access-Control-Request-Method": "POST"})
        self.assertIsNone(bad.headers.get("access-control-allow-origin"))

    def test_analyze_once(self):
        with sample() as m:
            r = self.client.get("/api/analyze-once?repo=o/r")
        self.assertEqual(r.json()["commit"], SHA)


if __name__ == "__main__":
    unittest.main()
