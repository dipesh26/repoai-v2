"""What stands in front of an analysis: saved results, one uncached run at a time, per-visitor limits, sign-in check.

Shared state lives in Upstash when configured. If it cannot be reached, analysis still runs,
without cache or limits. Nothing here stores a token or a plain IP address.
"""
import base64
import gzip
import hashlib
import json
import os
import time
import urllib.error
import urllib.request
import uuid
from datetime import datetime, timezone

from .ai.providers import clean_key
from .config import INDEX_MAX_CHARS, BUSY_RETRY_S, CACHE_TTL_S, CACHE_VERSION, LIMIT_PER_HOUR, LOCK_TTL_S, USER_CHECK_TTL_S

LOCK_KEY = "lock:analyze"


def _hash(text):
    return hashlib.sha256(text.encode()).hexdigest()[:24]


def _quiet(call, default=None):
    """A store problem must never stop an analysis."""
    try:
        return call()
    except Exception as e:
        print(f"store unavailable: {type(e).__name__}")   # the type only, never values
        return default


def auth_settings():
    url = clean_key(os.environ.get("SUPABASE_URL")).strip("\"'").rstrip("/")
    key = clean_key(os.environ.get("SUPABASE_ANON_KEY")).strip("\"'")
    return (url, key) if url and key else None


def user_id(store, authorization):
    """The Supabase user id for a valid token, else None (the visitor is then treated as a guest)."""
    settings = auth_settings()
    token = clean_key((authorization or "")[7:]) if (authorization or "").lower().startswith("bearer ") else ""
    if not settings or not token or len(token) > 4096:
        return None
    key = "auth:" + _hash(token)
    known = _quiet(lambda: store.get(key))
    if known is not None:
        return known or None
    url, anon = settings
    req = urllib.request.Request(url + "/auth/v1/user", headers={"apikey": anon, "Authorization": "Bearer " + token})
    try:
        with urllib.request.urlopen(req, timeout=5) as r:
            uid = str(json.loads(r.read()).get("id") or "")
    except urllib.error.HTTPError as e:
        e.close()
        if e.code not in (401, 403):
            return None          # Supabase trouble: do not remember it as a bad token
        uid = ""
    except Exception:
        return None
    _quiet(lambda: store.set(key, uid, USER_CHECK_TTL_S))
    return uid or None


def client_ip(headers, fallback):
    """Vercel sets x-real-ip to the visitor's address."""
    ip = headers.get("x-real-ip") or headers.get("x-forwarded-for", "").split(",")[0]
    return ip.strip() or fallback or "unknown"


def take_limit(store, uid, ip, now=None, bucket="lim", limit=LIMIT_PER_HOUR):
    """Count one uncached run or chat question. Returns None if allowed, else seconds until the next hour."""
    now = time.time() if now is None else now
    who = "u:" + _hash(uid) if uid else "ip:" + _hash(ip)
    n = _quiet(lambda: store.incr(f"{bucket}:{who}:{int(now // 3600)}", ttl=3600), 0)
    return int(3600 - now % 3600) + 1 if n > limit else None


class Lock:
    """One uncached analysis at a time, shared by all server instances. Expires by itself if a run dies."""

    def __init__(self, store, clock=time.time):
        self.store, self.clock, self.token, self.held, self.renewed = store, clock, uuid.uuid4().hex, False, 0.0

    def acquire(self):
        got = _quiet(lambda: self.store.set_new(LOCK_KEY, self.token, LOCK_TTL_S), True)
        self.held, self.renewed = bool(got), self.clock()
        return self.held

    def keep(self):
        if self.held and self.clock() - self.renewed > LOCK_TTL_S / 4:
            self.renewed = self.clock()
            _quiet(lambda: self.store.set(LOCK_KEY, self.token, LOCK_TTL_S))

    def release(self):
        if self.held:
            self.held = False
            _quiet(lambda: self.store.get(LOCK_KEY) == self.token and self.store.delete(LOCK_KEY))


def cache_key(repo, sha):
    return f"res:{CACHE_VERSION}:{repo.lower()}:{sha}"


def load(store, repo, sha):
    raw = _quiet(lambda: store.get(cache_key(repo, sha)))
    if not raw:
        return None
    return _quiet(lambda: json.loads(gzip.decompress(base64.b64decode(raw))))


def save(store, repo, sha, entry):
    """Save a complete result. An earlier AI overview of the same commit is kept if this run had none."""
    if not entry.get("insights"):
        old = load(store, repo, sha)
        if old and old.get("insights"):
            entry = {**entry, "insights": old["insights"]}
    entry = {**entry, "savedAt": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")}
    raw = base64.b64encode(gzip.compress(json.dumps(entry, separators=(",", ":")).encode())).decode()
    _quiet(lambda: store.set(cache_key(repo, sha), raw, CACHE_TTL_S))


def _pack(value):
    return base64.b64encode(gzip.compress(json.dumps(value, separators=(",", ":")).encode())).decode()


def save_index(store, repo, sha, index):
    """The search index for chat. Too large an index is not saved: chat then searches by file name."""
    raw = _pack(index)
    if len(raw) <= INDEX_MAX_CHARS:
        _quiet(lambda: store.set("idx:" + cache_key(repo, sha), raw, CACHE_TTL_S))


def load_index(store, repo, sha):
    raw = _quiet(lambda: store.get("idx:" + cache_key(repo, sha)))
    return _quiet(lambda: json.loads(gzip.decompress(base64.b64decode(raw)))) if raw else None


def replay(entry, want_ai):
    """The events for a saved result. savedAt and timings are those of the real run."""
    yield {"event": "cached", "savedAt": entry["savedAt"], "commit": entry["repo"].get("commitSha"), "t": 0}
    yield {"event": "repo", "repo": entry["repo"], "t": 0}
    if want_ai and entry.get("insights"):
        yield {"event": "insights", "insights": entry["insights"], "t": 0}
    yield {"event": "done", "partial": False, "timings": entry.get("timings", {}), "cached": True, "t": 0}


def record(events, store, repo, sha, lock, keep_ai=True):
    """Pass events through, keep the lock alive, and save the result if the run completed fully."""
    entry, failed = {}, False
    try:
        for ev in events:
            lock.keep()
            kind = ev["event"]
            if kind == "repo":
                entry["repo"] = ev["repo"]
            elif kind == "insights" and keep_ai and not ev["insights"].get("errors"):   # a visitor's AI output is not shared
                entry["insights"] = ev["insights"]
            elif kind == "error":
                failed = True
            elif kind == "done" and not failed and not ev.get("partial") and "repo" in entry:
                save(store, repo, sha, {**entry, "timings": ev.get("timings", {})})
            yield ev
    finally:
        lock.release()
