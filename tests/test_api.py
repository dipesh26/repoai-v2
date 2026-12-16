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

    def test_analyze_once(self):
        with sample() as m:
            r = self.client.get("/api/analyze-once?repo=o/r")
        self.assertEqual(r.json()["commit"], SHA)


if __name__ == "__main__":
    unittest.main()
