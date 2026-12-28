"""Chat: which files are read, which sentences may be shown, and the endpoint. GitHub and the model are fakes."""
import json
import os
import threading
import unittest
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from unittest import mock

try:
    from fastapi.testclient import TestClient
    import index
    HAVE = True
except Exception:
    HAVE = False

from repoai import chat
from repoai.ai.providers import GeminiClient, GroqClient, RateLimited, Reply
from repoai.ai.store import MemoryStore
from repoai.config import CHAT_PER_HOUR
from tests.helpers import SHA

SHOWN = {"src/auth.py": {1: "def login_user(name):", 2: "    return check_token(name)"}}


class Checks(unittest.TestCase):
    ANSWER = """Signing in starts in `login_user`, which asks for a token check.

It is a small function, so it is easy to follow.

### Steps
- `login_user` receives a name.
- `drop_all` then wipes the database.
- It hands the name to `check_token`.

```python
    return check_token(name)
```

### Invented
- See `ghost.py`.

SOURCES: [[src/auth.py:1-2]] [[src/db.py:1-3]] [[src/auth.py:2-9]]"""

    def test_natural_answer_keeps_structure_and_removes_invented_points_whole(self):
        blocks, cited, removed = chat.check_answer(self.ANSWER, SHOWN, chat.known_names(["src/auth.py"]))
        text = "\n".join(b for _, b in blocks)
        self.assertEqual([k for k, _ in blocks], ["text", "text", "heading", "bullet", "bullet", "code"])
        self.assertIn("so it is easy to follow.", text)          # a plain sentence needs no code name
        self.assertNotIn("drop_all", text)
        self.assertNotIn("Invented", text)                        # a heading with nothing left goes too
        self.assertNotIn("[[", text)
        self.assertEqual(removed, 2)
        self.assertEqual(cited, [("src/auth.py", 1, 2), ("src/auth.py", 2, 2)])

    def test_options_are_fine_and_steps_are_renumbered(self):
        answer = "1. Run it with `--help`.\n2. `nope_fn` runs.\n3. `login_user` starts."
        blocks, _, _ = chat.check_answer(answer, SHOWN, set())
        self.assertEqual([t for _, t in blocks], ["1. Run it with `--help`.", "2. `login_user` starts."])

    def test_made_up_example_is_shown_and_labelled(self):
        answer = "Here is one:\n```python\nresult = my_demo()\n```\nThen `my_demo` runs."
        blocks, _, removed = chat.check_answer(answer, SHOWN, set())
        self.assertEqual([k for k, _ in blocks], ["text", "text", "code", "text"])
        self.assertEqual(blocks[1][1], "*Example, not from the repository:*")
        self.assertEqual(removed, 0)

    def test_references_inside_the_text_are_stripped(self):
        for line in ["It starts here (lines 29\u201131).", "It starts here (source: `a.py` lines 8\u20115).",
                     "It starts here, on line 4.", "It starts here [lines 2-3]."]:
            self.assertEqual(chat.without_references(line), "It starts here.", line)
        self.assertEqual(chat.without_references("**Sources:** `a.py` 80-85"), "")
        self.assertEqual(chat.without_references("Source code is in `src`."), "Source code is in `src`.")

    def test_product_names_pass_and_something_is_always_salvaged(self):
        blocks, _, removed = chat.check_answer("It also works with ReactDOM on the web.", SHOWN, set())
        self.assertEqual(removed, 0)
        checker = chat.Checker(SHOWN, set())
        self.assertEqual(checker.salvage("`login_user` starts it. `nope_fn` ends it."), [("text", "`login_user` starts it.")])

    def test_a_common_word_does_not_hide_the_definition(self):
        text = "\n".join(["import react"] * 70 + ["export function useState(x) {", "}"])
        rows = chat.excerpt(text, ["usestate", "react"], 900)
        self.assertIn(71, rows)

    def test_a_name_is_highlighted_once(self):
        blocks, _, _ = chat.check_answer("`login_user` and `name`.\n\n`name` again, `login_user` too.", SHOWN, set())
        self.assertEqual(blocks[1][1], "name again, `login_user` too.")

    def test_picks_the_attached_and_matching_files(self):
        sizes = {"README.md": 10, "src/auth.py": 10, "src/db.py": 10, "tests/test_auth.py": 10, "logo.png": 10}
        got = chat.pick_files(sizes, chat.terms(["How does auth work?"]), "src/db.py", [])
        self.assertEqual(got[:2], ["src/db.py", "src/auth.py"])
        self.assertIn("README.md", got)
        self.assertNotIn("logo.png", got)

    def test_never_guesses_from_fixtures(self):
        sizes = {"README.md": 10, "fixtures/art/app.js": 10, "packages/a/src/index.js": 10}
        self.assertEqual(chat.pick_files(sizes, ["architecture"], None, []), ["README.md", "packages/a/src/index.js"])

    def test_long_file_keeps_the_matching_part(self):
        text = "\n".join(["x = 1"] * 400 + ["def login_user():", "    pass"])
        rows = chat.excerpt(text, ["login_user"], 1000)
        self.assertIn(401, rows)


class FakeRouter:
    def __init__(self, text):
        self.text, self.prompts = text, []

    def call(self, stage, prompt, max_tokens, **kw):
        self.prompts.append((stage, prompt))
        return Reply(self.text, "groq", "model-x", 10, 5)


@unittest.skipUnless(HAVE, "fastapi and httpx are not installed")
class ChatApi(unittest.TestCase):
    def setUp(self):
        self.client = TestClient(index.app)
        os.environ.pop("DEV_ACCESS_KEY", None)
        for p in (mock.patch.object(index, "_store", MemoryStore()),
                  mock.patch.object(chat.github, "fetch_tree", return_value=(
                      [{"path": "src/auth.py", "size": 60, "mode": "100644", "type": "blob"}], False, 0)),
                  mock.patch.object(chat, "fetch", return_value="def login_user(name):\n    return check_token(name)")):
            p.start()
            self.addCleanup(p.stop)

    def ask(self, router, **extra):
        body = {"repoId": "o/r", "commitSha": SHA, "message": "how does auth work", **extra}
        with mock.patch.object(index, "make_router", return_value=router):
            return self.client.post("/api/chat", json=body)

    def events(self, r):
        return [json.loads(x) for x in r.text.splitlines() if x]

    def test_only_checked_sentences_are_streamed(self):
        router = FakeRouter("`login_user` calls `check_token`.\n\n`drop_all` wipes data.\nSOURCES: [[src/auth.py:1-2]]")
        events = self.events(self.ask(router, history=[{"role": "user", "content": "hi"}, "junk"]))
        text = "".join(e["content"] for e in events if e["type"] == "token")
        self.assertIn("check_token", text)
        self.assertNotIn("drop_all", text)
        self.assertIn({"type": "citation", "path": "src/auth.py", "startLine": 1, "endLine": 2}, events)
        self.assertEqual(next(e for e in events if e["type"] == "check")["removedSentences"], 1)
        self.assertEqual(events[-1]["type"], "done")
        self.assertEqual(router.prompts[0][0], "chat")

    def test_nothing_checked_says_so(self):
        events = self.events(self.ask(FakeRouter("UNKNOWN")))
        self.assertEqual([e["content"] for e in events if e["type"] == "token"], [chat.NOTHING])

    def test_no_keys_bad_request_and_limit(self):
        self.assertEqual(self.events(self.ask(None))[-1]["code"], "ai_unavailable")
        self.assertEqual(self.ask(None, commitSha="main").status_code, 400)
        for _ in range(CHAT_PER_HOUR - 1):
            self.ask(FakeRouter("UNKNOWN"))
        r = self.ask(FakeRouter("UNKNOWN"))
        self.assertEqual((r.status_code, r.json()["error"]), (429, "limit"))

    def test_unknown_commit_asks_for_a_new_analysis(self):
        error = chat.github.GitHubError("empty_repo", "x")
        with mock.patch.object(chat.github, "fetch_tree", side_effect=error):
            self.assertEqual(self.events(self.ask(None))[-1]["code"], "not_indexed")

    def test_access_key(self):
        with mock.patch.dict(os.environ, {"DEV_ACCESS_KEY": "k1"}):
            self.assertEqual(self.ask(None).status_code, 401)
            with mock.patch.object(index, "make_router", return_value=None):
                r = self.client.post("/api/chat", headers={"x-access-key": "k1"},
                                     json={"repoId": "o/r", "commitSha": SHA, "message": "hi"})
        self.assertEqual(r.status_code, 200)


@unittest.skipUnless(HAVE, "fastapi and httpx are not installed")
class LocalChatApi(unittest.TestCase):
    CODE = "def login_user(name):\n    return check_token(name)"

    def setUp(self):
        self.client = TestClient(index.app)
        os.environ.pop("DEV_ACCESS_KEY", None)
        self.store = MemoryStore()
        p = mock.patch.object(index, "_store", self.store)
        p.start()
        self.addCleanup(p.stop)

    def ask(self, router, files):
        with mock.patch.object(index, "make_router", return_value=router):
            return self.client.post("/api/chat/local", json={"message": "how does login work", "files": files})

    def events(self, r):
        return [json.loads(x) for x in r.text.splitlines() if x]

    def test_checked_answer_from_sent_files_and_nothing_is_stored(self):
        router = FakeRouter("`login_user` calls `check_token`.\n\n`wipe_all` runs.\nSOURCES: [[app/auth.py:1-2]]")
        events = self.events(self.ask(router, [{"path": "app/auth.py", "content": self.CODE}]))
        self.assertEqual("".join(e["content"] for e in events if e["type"] == "token").strip(), "`login_user` calls `check_token`.")
        self.assertEqual(events[-1]["type"], "done")
        self.assertFalse(any("check_token" in str(v) for v in self.store.d.values()))

    def test_secrets_never_reach_the_model(self):
        router = FakeRouter("UNKNOWN")
        fake_key = "AIza" + "x" * 35
        self.ask(router, [{"path": ".env", "content": "A=hidden1"}, {"path": "c.py", "content": f"K='{fake_key}'"},
                          {"path": "ok.py", "content": self.CODE}])
        sent = router.prompts[0][1]
        self.assertNotIn("hidden1", sent)
        self.assertNotIn(fake_key, sent)
        self.assertIn("ok.py", sent)
        only_secret = self.events(self.ask(router, [{"path": ".env.local", "content": "A=1"}]))
        self.assertEqual(only_secret[-1]["code"], "no_files")

    def test_size_and_count_limits(self):
        one = {"path": "a.py", "content": "x = 1"}
        for files in ([], [one] * 6, [{"path": "a.py", "content": "x" * 100_001}], [{"path": "a\n=== FILE b", "content": "x"}]):
            self.assertEqual(self.ask(None, files).status_code, 400)


class Streaming(unittest.TestCase):
    def test_paragraph_is_shown_before_the_model_finishes(self):
        log = []

        def pieces():
            yield "`login_user` starts it."
            yield "\n\nThe rest"
            log.append("model still writing")
            yield " follows.\nSOURCES: [[src/auth.py:1-2]]"

        class Router:
            def call(self, stage, prompt, n, stream=False, **kw):
                return Reply("", "groq", "m", chunks=pieces())

        events = []
        for ev in chat.respond("x", "q", [], SHOWN, [], set(), Router()):
            events.append(ev)
            if ev["type"] == "token":
                log.append("shown")
        self.assertEqual(log[0], "shown")
        self.assertLess(log.index("shown"), log.index("model still writing"))
        self.assertEqual("".join(e["content"] for e in events if e["type"] == "token"),
                         "`login_user` starts it.\n\nThe rest follows.")
        self.assertEqual(sum(e["type"] == "citation" for e in events), 1)

    def test_both_providers_read_their_streams(self):
        class Handler(BaseHTTPRequestHandler):
            def log_message(self, *a):
                pass

            def do_POST(self):
                self.rfile.read(int(self.headers["Content-Length"]))
                if "busy" in self.path or self.headers.get("x-goog-api-key") == "busy-key-123":
                    self.send_response(429)
                    self.send_header("Content-Length", "0")
                    self.end_headers()
                    return
                if "alt=sse" in self.path:
                    rows = [{"candidates": [{"content": {"parts": [{"text": w}]}}]} for w in ("Hel", "lo")]
                else:
                    rows = [{"choices": [{"delta": {"content": w}}]} for w in ("Hel", "lo")]
                body = "".join(f"data: {json.dumps(r)}\n\n" for r in rows) + "data: [DONE]\n\n"
                self.send_response(200)
                self.send_header("Content-Length", str(len(body)))
                self.end_headers()
                self.wfile.write(body.encode())

        server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
        threading.Thread(target=server.serve_forever, daemon=True).start()
        base = f"http://127.0.0.1:{server.server_address[1]}"
        for client in (GeminiClient("key-12345678", base), GroqClient("key-12345678", base)):
            self.assertEqual("".join(client.stream("m", "p", 10).chunks), "Hello")
        with self.assertRaises(RateLimited):
            GeminiClient("busy-key-123", base).stream("m", "p", 10)
        server.shutdown()
        server.server_close()
