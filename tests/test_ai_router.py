import unittest
from datetime import datetime, timezone

from repoai.ai.providers import AuthFailed, BadRequest, RateLimited, Reply, Unavailable
from repoai.ai.router import (AllModelsUnavailable, PinnedModelUnavailable, Router, seconds_until_pacific_midnight)
from repoai.ai.store import MemoryStore

# 2026-12-17 20:00 UTC is 12:00 in Pacific time, so 12 hours before the Gemini daily reset
NOON_PACIFIC = datetime(2026, 12, 17, 20, 0, tzinfo=timezone.utc).timestamp()


class Clock:
    def __init__(self):
        self.t = NOON_PACIFIC
        self.sleeps = []

    def __call__(self):
        return self.t

    def sleep(self, s):
        self.sleeps.append(s)
        self.t += s


class Fake:
    def __init__(self, provider, script=None):
        self.provider, self.script, self.calls = provider, script or {}, []

    def generate(self, model, prompt, max_tokens, temperature=0.2, timeout=60):
        self.calls.append(model)
        queue = self.script.get(model, [])
        outcome = queue.pop(0) if queue else None
        if isinstance(outcome, Exception):
            raise outcome
        return Reply("answer from " + model, self.provider, model, 10, 5, 0.5, "STOP", {})


def make(script_a=None, script_b=None, limits=None, chain=None):
    clock = Clock()
    a, b = Fake("gemini", script_a), Fake("gemini", script_b)
    chain = chain or [("gemini", "A"), ("gemini", "B")]
    clients = {"gemini": a}
    # one fake client serves both models so the call log is shared
    a.script.update(script_b or {})
    router = Router(clients, {"summary": chain}, limits or {}, MemoryStore(clock), clock, clock.sleep)
    return router, a, clock


class RouterTests(unittest.TestCase):
    def test_first_model_answers(self):
        r, f, _ = make()
        reply = r.call("summary", "hello", 50)
        self.assertEqual(reply.model, "A")
        self.assertEqual(f.calls, ["A"])
        self.assertEqual(r.provenance.summary()["stages"]["summary"]["models"]["A"]["requests"], 1)

    def test_unavailable_model_is_retried_then_skipped_then_tried_again_later(self):
        r, f, clock = make({"A": [Unavailable("HTTP 503"), Unavailable("HTTP 503")]})
        self.assertEqual(r.call("summary", "x", 50).model, "B")
        self.assertEqual(f.calls, ["A", "A", "B"])
        self.assertEqual(clock.sleeps, [2])
        self.assertEqual(r.call("summary", "x", 50).model, "B")       # A is marked down, not tried
        self.assertEqual(f.calls, ["A", "A", "B", "B"])
        clock.t += 125
        self.assertEqual(r.call("summary", "x", 50).model, "A")       # mark expired
        fb = r.provenance.summary()["stages"]["summary"]["fallbacks"]
        self.assertIn("A | unavailable | HTTP 503", fb)

    def test_daily_limit_marks_the_model_until_the_pacific_reset(self):
        self.assertEqual(seconds_until_pacific_midnight(NOON_PACIFIC), 43200)
        r, f, clock = make({"A": [RateLimited("day", None, "quota per day")]})
        self.assertEqual(r.call("summary", "x", 50).model, "B")
        clock.t += 43000
        self.assertEqual(r.call("summary", "x", 50).model, "B")       # still used up
        self.assertEqual(f.calls.count("A"), 1)
        clock.t += 300                                                  # past midnight Pacific
        self.assertEqual(r.call("summary", "x", 50).model, "A")

    def test_short_minute_limit_waits_and_retries_the_same_model(self):
        r, f, clock = make({"A": [RateLimited("minute", 5.0)]})
        self.assertEqual(r.call("summary", "x", 50).model, "A")
        self.assertEqual(clock.sleeps, [5.5])
        self.assertEqual(f.calls, ["A", "A"])

    def test_long_minute_limit_cools_down_and_moves_on(self):
        r, f, clock = make({"A": [RateLimited("minute", 30.0)]})
        self.assertEqual(r.call("summary", "x", 50).model, "B")
        self.assertEqual(clock.sleeps, [])
        clock.t += 20
        self.assertEqual(r.call("summary", "x", 50).model, "B")       # still cooling down
        clock.t += 15
        self.assertEqual(r.call("summary", "x", 50).model, "A")

    def test_unknown_rate_limit_is_a_minute_limit_first_and_a_daily_limit_if_it_persists(self):
        r, f, clock = make({"A": [RateLimited("unknown"), RateLimited("unknown")]})
        self.assertEqual(r.call("summary", "x", 50).model, "B")       # treated as minute, cooldown 65 s
        clock.t += 100
        self.assertEqual(r.call("summary", "x", 50).model, "B")       # second unknown after a full window: daily
        clock.t += 70
        self.assertEqual(r.call("summary", "x", 50).model, "B")
        self.assertEqual(f.calls.count("A"), 2)                        # not tried again today

    def test_refused_model_is_not_tried_again_for_a_day(self):
        r, f, clock = make({"A": [BadRequest("HTTP 404")]})
        self.assertEqual(r.call("summary", "x", 50).model, "B")
        clock.t += 80000
        self.assertEqual(r.call("summary", "x", 50).model, "B")
        clock.t += 7000
        self.assertEqual(r.call("summary", "x", 50).model, "A")

    def test_a_refused_key_stops_everything(self):
        r, f, _ = make({"A": [AuthFailed("key refused")]})
        with self.assertRaises(AuthFailed):
            r.call("summary", "x", 50)
        self.assertEqual(f.calls, ["A"])

    def test_when_nothing_works_the_reasons_are_reported(self):
        r, f, _ = make({"A": [Unavailable("x")] * 2, "B": [Unavailable("y")] * 2})
        with self.assertRaises(AllModelsUnavailable) as cm:
            r.call("summary", "x", 50)
        self.assertEqual([a["model"] for a in cm.exception.attempts if a["outcome"] == "unavailable"], ["A", "B"])

    def test_pinned_call_uses_one_model_and_never_falls_back(self):
        r, f, _ = make()
        self.assertEqual(r.call("summary", "x", 50, pin=("gemini", "B")).model, "B")
        self.assertEqual(f.calls, ["B"])
        r2, f2, _ = make({"B": [Unavailable("x")] * 2})
        with self.assertRaises(PinnedModelUnavailable):
            r2.call("summary", "x", 50, pin=("gemini", "B"))
        self.assertNotIn("A", f2.calls)

    def test_prompt_too_big_for_a_models_token_limit_skips_it(self):
        limits = {("gemini", "A"): {"rpm": 30, "tpm": 16_000, "rpd": 14_400}, ("gemini", "B"): {"rpm": 15, "tpm": 250_000, "rpd": 500}}
        r, f, _ = make(limits=limits)
        self.assertEqual(r.call("summary", "x" * 60_000, 500).model, "B")   # about 20,000 tokens
        self.assertEqual(f.calls, ["B"])
        self.assertEqual(r.call("summary", "short", 100).model, "A")

    def test_own_minute_budget_moves_on_before_the_provider_has_to_refuse(self):
        limits = {("gemini", "A"): {"rpm": 15, "tpm": 250_000, "rpd": 500}}
        r, f, clock = make(limits=limits)
        models = [r.call("summary", "x", 50).model for _ in range(14)]
        self.assertEqual(models, ["A"] * 13 + ["B"])
        clock.t += 60                                                        # new minute
        self.assertEqual(r.call("summary", "x", 50).model, "A")

    def test_time_budget_is_respected(self):
        r, f, _ = make()
        with self.assertRaises(AllModelsUnavailable) as cm:
            r.call("summary", "x", 50, budget_s=0.5)
        self.assertEqual(f.calls, [])
        self.assertEqual(cm.exception.attempts[0]["why"], "time budget used")

    def test_missing_provider_key_is_skipped(self):
        r, f, _ = make(chain=[("groq", "G"), ("gemini", "A")])
        self.assertEqual(r.call("summary", "x", 50).model, "A")

    def test_provenance_summary_counts_tokens_per_model(self):
        r, f, _ = make()
        r.call("summary", "x", 50)
        r.call("summary", "x", 50)
        s = r.provenance.summary()
        self.assertEqual(s["requests"], 2)
        self.assertEqual(s["stages"]["summary"]["models"]["A"]["prompt_tokens"], 20)


class LearnFromHeadersTests(unittest.TestCase):
    def test_groq_headers_update_limits_and_park_an_exhausted_model(self):
        clock = Clock()
        client = Fake("groq")
        orig = client.generate

        def with_headers(model, prompt, max_tokens, temperature=0.2, timeout=60):
            r = orig(model, prompt, max_tokens, temperature, timeout)
            r.headers = {"x-ratelimit-limit-requests": "100", "x-ratelimit-limit-tokens": "8000",
                         "x-ratelimit-remaining-requests": "0", "x-ratelimit-reset-requests": "14m24s"}
            return r

        client.generate = with_headers
        limits = {("groq", "G"): {"rpm": 30, "tpm": 8000, "rpd": 1000}}
        router = Router({"groq": client}, {"chat": [("groq", "G"), ("groq", "H")]}, limits, MemoryStore(clock), clock, clock.sleep)
        self.assertEqual(router.call("chat", "hi", 50).model, "G")
        self.assertEqual(router.limits[("groq", "G")]["rpd"], 100)
        self.assertEqual(router.call("chat", "hi", 50).model, "H")        # G has no requests left, parked
        clock.t += 900                                                      # 14m24s passed
        self.assertEqual(router.call("chat", "hi", 50).model, "G")


if __name__ == "__main__":
    unittest.main()
