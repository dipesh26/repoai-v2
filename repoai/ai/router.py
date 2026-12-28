"""The router: tries models in order, remembers which are used up or down, and records who answered.

Rules (decision 28):
  per-minute limit  -> wait briefly if the wait is short, otherwise cool down and try the next model
  daily limit       -> mark the model used up until the quota resets (midnight Pacific for Gemini)
  503 or timeout    -> retry once, then mark the model down for a short while and try the next model
  400 or 404        -> mark the model refused for a day
  key refused       -> stop (every model of that provider would fail the same way)
Pinned calls (evaluation mode) use exactly one model and never fall back.
"""
import json
import time
from datetime import datetime, timedelta

from .providers import AuthFailed, BadRequest, RateLimited, Unavailable


class AllModelsUnavailable(Exception):
    def __init__(self, attempts):
        super().__init__("no model could answer")
        self.attempts = attempts


class PinnedModelUnavailable(Exception):
    def __init__(self, attempts):
        super().__init__("the pinned model could not answer")
        self.attempts = attempts


def seconds_until_pacific_midnight(now_ts):
    from zoneinfo import ZoneInfo
    tz = ZoneInfo("America/Los_Angeles")
    now = datetime.fromtimestamp(now_ts, tz)
    nxt = (now + timedelta(days=1)).replace(hour=0, minute=0, second=0, microsecond=0)
    return (nxt - now).total_seconds()


class Provenance:
    """Which model produced what, for the Details panel and the paper."""

    def __init__(self):
        self.calls = []

    def record(self, stage, reply, before):
        self.calls.append({"stage": stage, "provider": reply.provider, "model": reply.model,
                           "prompt_tokens": reply.prompt_tokens, "completion_tokens": reply.completion_tokens,
                           "seconds": reply.seconds, "before": [a for a in before if a["outcome"] != "ok"]})

    def summary(self):
        stages = {}
        for c in self.calls:
            s = stages.setdefault(c["stage"], {"models": {}, "fallbacks": {}})
            m = s["models"].setdefault(c["model"], {"provider": c["provider"], "requests": 0, "prompt_tokens": 0,
                                                    "completion_tokens": 0, "seconds": 0.0})
            m["requests"] += 1
            m["prompt_tokens"] += c["prompt_tokens"]
            m["completion_tokens"] += c["completion_tokens"]
            m["seconds"] = round(m["seconds"] + c["seconds"], 2)
            for a in c["before"]:
                key = f"{a['model']} | {a['outcome']}" + (f" | {a['why']}" if a.get("why") else "")
                s["fallbacks"][key] = s["fallbacks"].get(key, 0) + 1
        return {"requests": len(self.calls), "stages": stages}


class Router:
    def __init__(self, clients, chains, limits, store, clock=time.time, sleep=time.sleep):
        self.clients, self.chains, self.limits, self.store = clients, chains, limits, store
        self.clock, self.sleep = clock, sleep
        self.provenance = Provenance()

    # ---------------------------------------------------------------- marks and counters
    def _mark(self, provider, model, seconds, why):
        self.store.set(f"mark:{provider}:{model}", json.dumps({"until": self.clock() + seconds, "why": why}),
                       ttl=int(seconds) + 1)

    def _marked(self, provider, model):
        v = self.store.get(f"mark:{provider}:{model}")
        if not v:
            return None
        d = json.loads(v)
        return d if d["until"] > self.clock() else None

    def _bucket(self):
        return int(self.clock() // 60)

    def _fits(self, provider, model, lim, tokens):
        """Our own minute budget, so we avoid wasted 429s. The provider's 429 stays the final truth."""
        if lim.get("tpm") and tokens > lim["tpm"] * 0.9:
            return False, "too large for this model's per-minute token limit"
        b = self._bucket()
        used_rpm = int(self.store.get(f"rpm:{provider}:{model}:{b}") or 0)
        used_tpm = int(self.store.get(f"tpm:{provider}:{model}:{b}") or 0)
        if lim.get("rpm") and used_rpm >= lim["rpm"] * 0.85:
            return False, "per-minute request budget used"
        if lim.get("tpm") and used_tpm + tokens > lim["tpm"] * 0.9:
            return False, "per-minute token budget used"
        return True, ""

    def _reserve(self, provider, model, tokens):
        b = self._bucket()
        self.store.incr(f"rpm:{provider}:{model}:{b}", 1, ttl=120)
        self.store.incr(f"tpm:{provider}:{model}:{b}", tokens, ttl=120)

    def _learn(self, provider, model, reply):
        """Groq reports its real limits in headers. Use them instead of the table."""
        h = reply.headers or {}
        try:
            lim = dict(self.limits.get((provider, model)) or {})
            if h.get("x-ratelimit-limit-requests"):
                lim["rpd"] = int(h["x-ratelimit-limit-requests"])
            if h.get("x-ratelimit-limit-tokens"):
                lim["tpm"] = int(h["x-ratelimit-limit-tokens"])
            if lim:
                self.limits[(provider, model)] = lim
            if h.get("x-ratelimit-remaining-requests") == "0":
                from .providers import parse_duration
                self._mark(provider, model, parse_duration(h.get("x-ratelimit-reset-requests")) or 3600, "daily limit used up")
        except (ValueError, TypeError):
            pass

    # ---------------------------------------------------------------- the call
    def call(self, stage, prompt, max_tokens, budget_s=30.0, pin=None, temperature=0.2, per_call_timeout=20.0, stream=False):
        est_in = max(1, len(prompt) // 3)            # rough: about 3 characters per token
        tokens = est_in + max_tokens
        deadline = self.clock() + budget_s
        chain = [pin] if pin else list(self.chains.get(stage, []))
        attempts = []
        for provider, model in chain:
            client = self.clients.get(provider)
            if client is None:
                attempts.append({"model": model, "outcome": "skipped", "why": "no key for this provider"})
                continue
            if not pin:
                mk = self._marked(provider, model)
                if mk:
                    attempts.append({"model": model, "outcome": "skipped", "why": mk["why"]})
                    continue
                lim = self.limits.get((provider, model))
                if lim:
                    ok, why = self._fits(provider, model, lim, tokens)
                    if not ok:
                        attempts.append({"model": model, "outcome": "skipped", "why": why})
                        continue
            reply = self._try(client, provider, model, prompt, max_tokens, temperature, deadline, tokens, attempts, per_call_timeout, stream)
            if reply:
                self.provenance.record(stage, reply, attempts)
                return reply
            if pin:
                raise PinnedModelUnavailable(attempts)
        raise AllModelsUnavailable(attempts)

    def _try(self, client, provider, model, prompt, max_tokens, temperature, deadline, tokens, attempts, per_call_timeout=20.0, stream=False):
        for attempt in (1, 2):
            remaining = deadline - self.clock()
            if remaining <= 1:
                attempts.append({"model": model, "outcome": "skipped", "why": "time budget used"})
                return None
            self._reserve(provider, model, tokens)
            try:
                reply = (client.stream if stream else client.generate)(model, prompt, max_tokens, temperature, timeout=min(per_call_timeout, max(5, remaining)))
                attempts.append({"model": model, "outcome": "ok"})
                self._learn(provider, model, reply)
                return reply
            except RateLimited as e:
                scope = e.scope
                if scope == "unknown":
                    key = f"unk:{provider}:{model}"
                    first = self.store.get(key)
                    if first and self.clock() - float(first) >= 90:
                        scope = "day"            # still limited after a full minute window: treat as daily
                    else:
                        scope = "minute"
                        if not first:
                            self.store.set(key, str(self.clock()), ttl=600)
                if scope == "day":
                    secs = seconds_until_pacific_midnight(self.clock()) if provider == "gemini" else (e.retry_after or 3600)
                    self._mark(provider, model, secs, "daily limit used up")
                    attempts.append({"model": model, "outcome": "rate limited (day)", "why": e.excerpt[:200]})
                    return None
                wait = e.retry_after if e.retry_after is not None else 15.0
                if attempt == 1 and wait <= 12 and wait < remaining - 3:
                    attempts.append({"model": model, "outcome": "rate limited (minute), waited", "why": f"{wait}s"})
                    self.sleep(wait + 0.5)
                    continue
                cool = (e.retry_after + 1) if e.retry_after is not None else 65
                self._mark(provider, model, cool, "per-minute limit")
                attempts.append({"model": model, "outcome": "rate limited (minute)", "why": e.excerpt[:200]})
                return None
            except Unavailable as e:
                if attempt == 1 and remaining > 6:
                    attempts.append({"model": model, "outcome": "unavailable, retried", "why": e.message})
                    self.sleep(2)
                    continue
                n = self.store.incr(f"fails:{provider}:{model}", 1, ttl=600)
                self._mark(provider, model, 120 if n < 3 else 600, "unavailable")
                attempts.append({"model": model, "outcome": "unavailable", "why": e.message})
                return None
            except BadRequest as e:
                self._mark(provider, model, 86400, "model refused the request")
                attempts.append({"model": model, "outcome": "refused", "why": e.excerpt[:200]})
                return None
            except AuthFailed:
                raise
        return None
