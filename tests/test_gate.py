"""Cache, one-at-a-time lock, limits and sign-in check. GitHub, Supabase and Upstash are fakes."""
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

from repoai import gate
from repoai.ai.store import MemoryStore, UpstashStore, get_store
from repoai.config import LIMIT_PER_HOUR, LOCK_TTL_S
from tests.helpers import SHA, sample


def server(handler):
    s = ThreadingHTTPServer(("127.0.0.1", 0), handler)
    threading.Thread(target=s.serve_forever, daemon=True).start()
    return s, f"http://127.0.0.1:{s.server_address[1]}"


class Broken:
    def __getattr__(self, name):
        def fail(*a, **k):
            raise OSError("down")
        return fail


class Gate(unittest.TestCase):
    def test_broken_store_never_blocks(self):
        lock = gate.Lock(Broken())
        self.assertTrue(lock.acquire())
        lock.keep()
        lock.release()
        self.assertIsNone(gate.load(Broken(), "o/r", SHA))
        self.assertIsNone(gate.take_limit(Broken(), None, "1.2.3.4"))
        gate.save(Broken(), "o/r", SHA, {"repo": {}})

    def test_lock_is_exclusive_and_expires(self):
        now = [0.0]
        store = MemoryStore(clock=lambda: now[0])
        a, b = gate.Lock(store), gate.Lock(store)
        self.assertTrue(a.acquire())
        self.assertFalse(b.acquire())
        now[0] = LOCK_TTL_S + 1
        self.assertTrue(b.acquire())
        a.release()                                   # an old owner must not free the new lock
        self.assertFalse(gate.Lock(store).acquire())

    def test_limit_is_per_visitor_and_resets(self):
        store = MemoryStore()
        for _ in range(LIMIT_PER_HOUR):
            self.assertIsNone(gate.take_limit(store, None, "1.1.1.1", now=7200))
        self.assertEqual(gate.take_limit(store, None, "1.1.1.1", now=7200), 3601)
        self.assertIsNone(gate.take_limit(store, None, "2.2.2.2", now=7200))
        self.assertIsNone(gate.take_limit(store, "user", "1.1.1.1", now=7200))
        self.assertIsNone(gate.take_limit(store, None, "1.1.1.1", now=10800))
        self.assertFalse(any("1.1.1.1" in k for k in store.d))

    def test_sign_in_check(self):
        calls = []

        class Supabase(BaseHTTPRequestHandler):
            def log_message(self, *a):
                pass

            def do_GET(self):
                calls.append(self.path)
                good = self.headers.get("Authorization") == "Bearer good" and self.headers.get("apikey") == "anon"
                body = b'{"id":"u1"}' if good else b"{}"
                self.send_response(200 if good else 401)
                self.send_header("Content-Length", str(len(body)))
                self.end_headers()
                self.wfile.write(body)

        s, url = server(Supabase)
        store = MemoryStore()
        with mock.patch.dict(os.environ, {"SUPABASE_URL": f'"{url}/"', "SUPABASE_ANON_KEY": "anon\r\n"}):
            self.assertEqual(gate.user_id(store, "Bearer good"), "u1")
            self.assertEqual(gate.user_id(store, "Bearer good"), "u1")
            self.assertIsNone(gate.user_id(store, "Bearer bad"))
            self.assertIsNone(gate.user_id(store, "Bearer bad"))
            self.assertIsNone(gate.user_id(store, None))
        s.shutdown()
        s.server_close()
        self.assertEqual(calls, ["/auth/v1/user", "/auth/v1/user"])
        self.assertFalse(any("good" in k for k in store.d))

    def test_upstash_commands(self):
        seen = []

        class Upstash(BaseHTTPRequestHandler):
            def log_message(self, *a):
                pass

            def do_POST(self):
                cmd = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
                seen.append(cmd)
                body = json.dumps({"result": "OK" if cmd[0] == "SET" else 1}).encode()
                self.send_response(200)
                self.send_header("Content-Length", str(len(body)))
                self.end_headers()
                self.wfile.write(body)

        s, url = server(Upstash)
        with mock.patch.dict(os.environ, {"UPSTASH_REDIS_REST_URL": f'"{url}"', "UPSTASH_REDIS_REST_TOKEN": '"t"'}):
            store = get_store()
        self.assertIsInstance(store, UpstashStore)
        self.assertEqual(store.token, "t")
        self.assertTrue(store.set_new("k", "v", 9))
        store.delete("k")
        s.shutdown()
        s.server_close()
        self.assertEqual(seen, [["SET", "k", "v", "NX", "EX", 9], ["DEL", "k"]])


@unittest.skipUnless(HAVE, "fastapi and httpx are not installed")
class GateApi(unittest.TestCase):
    def setUp(self):
        self.client = TestClient(index.app)
        os.environ.pop("DEV_ACCESS_KEY", None)
        self.store = MemoryStore()
        patcher = mock.patch.object(index, "_store", self.store)
        patcher.start()
        self.addCleanup(patcher.stop)

    def post(self, **extra):
        return self.client.post("/api/repos/analyze", json={"url": "o/r", "ai": False, **extra})

    def events(self, r):
        return [json.loads(x) for x in r.text.splitlines() if x]

    def test_second_run_is_cached_and_fresh_skips_it(self):
        with sample() as m:
            first = self.events(self.post())
            downloads = sum(p.endswith(".zip") for p in m.requests)
            second = self.events(self.post())
            self.assertEqual(sum(p.endswith(".zip") for p in m.requests), downloads)
            third = self.events(self.post(fresh=True))
        self.assertEqual(first[-1]["event"], "done")
        self.assertEqual([e["event"] for e in second], ["cached", "repo", "done"])
        self.assertTrue(second[0]["savedAt"])
        self.assertEqual(second[1]["repo"], next(e for e in first if e["event"] == "repo")["repo"])
        self.assertEqual(second[2]["timings"], first[-1]["timings"])
        self.assertNotIn("cached", [e["event"] for e in third])

    def test_saved_result_without_overview_does_not_answer_an_ai_request(self):
        with sample() as m, mock.patch.object(index, "make_router", return_value=None):
            self.post()
            kinds = [e["event"] for e in self.events(self.post(ai=True))]
        self.assertNotIn("cached", kinds)

    def test_busy_then_free_again(self):
        other = gate.Lock(self.store)
        other.acquire()
        with sample():
            r = self.post()
            self.assertEqual(r.status_code, 429)
            self.assertEqual(r.json()["error"], "busy")
            other.release()
            self.assertEqual(self.post().status_code, 200)
        self.assertIsNone(self.store.get(gate.LOCK_KEY))

    def test_limit_counts_only_uncached_runs(self):
        with sample():
            for _ in range(LIMIT_PER_HOUR):
                self.assertEqual(self.post(fresh=True).status_code, 200)
            r = self.post(fresh=True)
            self.assertEqual(r.status_code, 429)
            self.assertEqual(r.json()["error"], "limit")
            self.assertGreater(r.json()["retryAfterS"], 0)
            self.assertEqual(self.post().status_code, 200)       # saved result still served
        self.assertIsNone(self.store.get(gate.LOCK_KEY))

    def test_unknown_repository_holds_no_lock(self):
        with sample():
            events = self.events(self.client.post("/api/repos/analyze", json={"url": "no/such", "ai": False}))
        self.assertEqual(events[0]["code"], "not_found")
        self.assertIsNone(self.store.get(gate.LOCK_KEY))

    def test_legacy_endpoints_closed_on_vercel_without_access_key(self):
        with mock.patch.dict(os.environ, {"VERCEL": "1"}):
            self.assertEqual(self.client.get("/api/analyze?repo=o/r").status_code, 404)

    def test_health_reports_the_store(self):
        h = self.client.get("/api/health").json()
        self.assertEqual(h["store"], {"type": "MemoryStore", "ok": True})
