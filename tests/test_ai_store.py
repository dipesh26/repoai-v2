import json
import os
import threading
import unittest
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

from repoai.ai.store import MemoryStore, UpstashStore, get_store


class Clock:
    t = 1000.0

    def __call__(self):
        return self.t


class MemoryStoreTests(unittest.TestCase):
    def test_values_expire(self):
        c = Clock()
        s = MemoryStore(c)
        s.set("a", "1", ttl=10)
        s.set("forever", "x")
        self.assertEqual(s.get("a"), "1")
        c.t += 11
        self.assertIsNone(s.get("a"))
        self.assertEqual(s.get("forever"), "x")

    def test_counters_keep_their_first_expiry(self):
        c = Clock()
        s = MemoryStore(c)
        self.assertEqual(s.incr("n", 1, ttl=60), 1)
        c.t += 30
        self.assertEqual(s.incr("n", 5, ttl=60), 6)
        c.t += 31                                   # past the first expiry, not the second
        self.assertIsNone(s.get("n"))
        self.assertEqual(s.incr("n", 1, ttl=60), 1)


DATA, LOG = {}, []


class Fake(BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def do_POST(self):
        n = int(self.headers.get("Content-Length", 0))
        cmd = json.loads(self.rfile.read(n))
        LOG.append((self.headers.get("Authorization"), cmd))
        op, args = cmd[0], cmd[1:]
        if op == "GET":
            res = DATA.get(args[0])
        elif op == "SET":
            DATA[args[0]] = args[1]
            res = "OK"
        elif op == "INCRBY":
            DATA[args[0]] = str(int(DATA.get(args[0], 0)) + int(args[1]))
            res = int(DATA[args[0]])
        elif op == "EXPIRE":
            res = 1
        else:
            res = None
        b = json.dumps({"result": res}).encode()
        self.send_response(200)
        self.send_header("Content-Length", str(len(b)))
        self.end_headers()
        self.wfile.write(b)


class UpstashTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.srv = ThreadingHTTPServer(("127.0.0.1", 0), Fake)
        threading.Thread(target=cls.srv.serve_forever, daemon=True).start()
        cls.url = f"http://127.0.0.1:{cls.srv.server_address[1]}"

    @classmethod
    def tearDownClass(cls):
        cls.srv.shutdown()
        cls.srv.server_close()

    def setUp(self):
        DATA.clear()
        LOG.clear()

    def test_wire_format_and_token(self):
        s = UpstashStore(self.url, "tok123\r\n")
        s.set("k", "v", ttl=60)
        self.assertEqual(s.get("k"), "v")
        self.assertEqual(LOG[0], ("Bearer tok123", ["SET", "k", "v", "EX", 60]))
        self.assertEqual(LOG[1][1], ["GET", "k"])

    def test_incr_sets_expiry_only_on_first_use(self):
        s = UpstashStore(self.url, "t")
        self.assertEqual(s.incr("n", 2, ttl=120), 2)
        self.assertEqual(s.incr("n", 3, ttl=120), 5)
        ops = [c[1][0] for c in LOG]
        self.assertEqual(ops, ["INCRBY", "EXPIRE", "INCRBY"])

    def test_store_choice_follows_the_settings(self):
        old = {k: os.environ.pop(k, None) for k in ("UPSTASH_REDIS_REST_URL", "UPSTASH_REDIS_REST_TOKEN")}
        try:
            self.assertIsInstance(get_store(), MemoryStore)
            os.environ["UPSTASH_REDIS_REST_URL"], os.environ["UPSTASH_REDIS_REST_TOKEN"] = self.url, "t"
            self.assertIsInstance(get_store(), UpstashStore)
        finally:
            for k, v in old.items():
                os.environ.pop(k, None)
                if v is not None:
                    os.environ[k] = v


if __name__ == "__main__":
    unittest.main()
