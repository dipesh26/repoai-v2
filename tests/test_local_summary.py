"""Summary and README draft for a local folder. The model is a stand-in."""
import os
import unittest
from unittest import mock

try:
    from fastapi.testclient import TestClient
    import index
    HAVE = True
except Exception:
    HAVE = False

from repoai import readme
from repoai.ai import summary
from repoai.ai.providers import Reply
from repoai.ai.store import MemoryStore

ANSWER = "## What it is\nA tool that greets. Run `hello`.\n## Where to start\n- Read `main.py`.\n- Read `ghost.py`."


class Router:
    def __init__(self):
        self.prompts = []

    def call(self, stage, prompt, max_tokens, **kw):
        self.prompts.append(prompt)
        return Reply(ANSWER, "groq", "m", 1, 1)


class Readme(unittest.TestCase):
    def test_draft_has_a_title_and_the_sections(self):
        sections, _ = summary.clean(ANSWER, ["main.py"], {"hello"}, "")
        self.assertEqual(readme.build("demo", sections, ["main.py"], lambda p: None),
                         "# demo\n\nA tool that greets. Run hello.\n\n----\n\n## Where to start\n\n- Read main.py.\n")


@unittest.skipUnless(HAVE, "fastapi and httpx are not installed")
class LocalSummaryApi(unittest.TestCase):
    def setUp(self):
        self.client = TestClient(index.app)
        os.environ.pop("DEV_ACCESS_KEY", None)
        self.store = MemoryStore()
        p = mock.patch.object(index, "_store", self.store)
        p.start()
        self.addCleanup(p.stop)

    def post(self, router, files, paths=()):
        with mock.patch.object(index, "make_router", return_value=router):
            return self.client.post("/api/summary/local", json={"name": "demo", "paths": list(paths), "files": files})

    def test_summary_and_readme_without_secrets_or_storage(self):
        router = Router()
        r = self.post(router, [{"path": "w/main.py", "content": "def hello():\n    pass"},
                               {"path": "w/.env", "content": "A=topsecret"}], ["w/main.py", "w/.env", "w/node_modules/x.js"])
        self.assertEqual(r.status_code, 200)
        self.assertEqual(r.json()["summary"][1]["items"], ["Read `main.py`."])
        self.assertTrue(r.json()["readme"].startswith("# demo\n"))
        self.assertNotIn("topsecret", router.prompts[0])
        self.assertNotIn("node_modules", router.prompts[0])
        self.assertFalse(any("hello" in str(v) for v in self.store.d.values()))

    def test_bad_requests_and_no_model(self):
        one = {"path": "a.py", "content": "x = 1"}
        self.assertEqual(self.post(Router(), []).status_code, 400)
        self.assertEqual(self.post(Router(), [one] * 13).status_code, 400)
        self.assertEqual(self.post(None, [one]).status_code, 503)
        self.assertEqual(self.post(Router(), [{"path": ".env", "content": "A=1"}]).status_code, 503)
