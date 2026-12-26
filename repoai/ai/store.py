"""Small shared state: marks, counters. Memory for one process, Upstash Redis when its settings exist."""
import json
import os
import threading
import time
import urllib.request

from .providers import clean_key


class MemoryStore:
    def __init__(self, clock=time.time):
        self.clock, self.d, self.lock = clock, {}, threading.Lock()

    def _alive(self, k):
        v = self.d.get(k)
        if v is None:
            return None
        if v[1] is not None and v[1] <= self.clock():
            del self.d[k]
            return None
        return v

    def get(self, k):
        v = self._alive(k)
        return v[0] if v else None

    def set(self, k, value, ttl=None):
        self.d[k] = (value, self.clock() + ttl if ttl else None)

    def set_new(self, k, value, ttl):
        """Set only if the key is absent. True when this call set it."""
        with self.lock:
            if self._alive(k):
                return False
            self.set(k, value, ttl)
            return True

    def delete(self, k):
        self.d.pop(k, None)

    def incr(self, k, by=1, ttl=None):
        with self.lock:
            v = self._alive(k)
            new = (int(v[0]) if v else 0) + by
            self.d[k] = (str(new), v[1] if v else (self.clock() + ttl if ttl else None))
            return new


class UpstashStore:
    """Redis over HTTPS (Upstash REST). Each call is one command."""

    def __init__(self, url, token):
        self.url, self.token = url.rstrip("/"), clean_key(token)

    def _cmd(self, *args):
        req = urllib.request.Request(self.url, data=json.dumps(list(args)).encode(), method="POST",
                                     headers={"Authorization": "Bearer " + self.token, "Content-Type": "application/json"})
        with urllib.request.urlopen(req, timeout=5) as r:
            return json.loads(r.read()).get("result")

    def get(self, k):
        return self._cmd("GET", k)

    def set(self, k, value, ttl=None):
        if ttl:
            self._cmd("SET", k, str(value), "EX", int(ttl))
        else:
            self._cmd("SET", k, str(value))

    def set_new(self, k, value, ttl):
        return self._cmd("SET", k, str(value), "NX", "EX", int(ttl)) == "OK"

    def delete(self, k):
        self._cmd("DEL", k)

    def incr(self, k, by=1, ttl=None):
        n = int(self._cmd("INCRBY", k, by))
        if ttl and n == by:
            self._cmd("EXPIRE", k, int(ttl))
        return n


def get_store():
    url, token = os.environ.get("UPSTASH_REDIS_REST_URL", ""), os.environ.get("UPSTASH_REDIS_REST_TOKEN", "")
    url, token = clean_key(url).strip("\"'"), clean_key(token).strip("\"'")   # pasted values may carry quotes
    if url and token:
        return UpstashStore(url, token)
    return MemoryStore()
