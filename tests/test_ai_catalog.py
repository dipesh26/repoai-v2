import unittest

from repoai.ai import catalog
from repoai.ai.discovery import ModelInfo, build_chains, report, usable

GEMINI_IDS = [
    "gemini-3.5-flash-lite", "gemini-3.1-flash-lite", "gemini-2.5-flash-lite", "gemini-3.6-flash",
    "gemini-2.5-flash", "gemma-4-31b-it", "gemma-4-26b-a4b-it",
    "gemini-3.5-flash", "gemini-3.7-flash",                            # on the account, no dashboard limits recorded
    "gemini-3.8-flash",                                                # blocked on purpose
    "gemini-2.5-flash-preview-tts", "gemini-flash-latest", "gemini-flash-lite-latest", "gemini-3.1-flash-image",
    "gemini-3-flash-preview", "gemini-omni-1.1-flash", "gemini-3.8-flash-tts", "gemini-embedding-1",
]
GROQ_IDS = [
    "openai/gpt-oss-120b", "openai/gpt-oss-20b", "qwen/qwen3.8-27b", "allam-2-7b",
    "openai/gpt-oss-safeguard-20b", "whisper-large-v3", "canopylabs/orpheus-v1-english",
    "meta-llama/llama-prompt-guard-2-22m",
]


def infos():
    out = []
    for p, ids in (("gemini", GEMINI_IDS), ("groq", GROQ_IDS)):
        for i in ids:
            d, tier, why, lim = catalog.classify(p, i)
            out.append(ModelInfo(p, i, d, tier or "", why, lim))
    return out


class CatalogTests(unittest.TestCase):
    def decisions(self):
        return {(i.provider, i.id): i.decision for i in infos()}

    def test_usable_models(self):
        d = self.decisions()
        for m in ("gemini-3.5-flash-lite", "gemini-3.1-flash-lite", "gemini-2.5-flash-lite", "gemini-3.6-flash",
                  "gemini-2.5-flash", "gemma-4-31b-it", "gemma-4-26b-a4b-it"):
            self.assertEqual(d[("gemini", m)], "use", m)
        for m in ("openai/gpt-oss-120b", "openai/gpt-oss-20b", "qwen/qwen3.8-27b"):
            self.assertEqual(d[("groq", m)], "use", m)

    def test_excluded_models(self):
        d = self.decisions()
        for m in ("gemini-3.8-flash", "gemini-2.5-flash-preview-tts", "gemini-flash-latest", "gemini-flash-lite-latest",
                  "gemini-3.1-flash-image", "gemini-3-flash-preview", "gemini-omni-1.1-flash", "gemini-3.8-flash-tts",
                  "gemini-embedding-1"):
            self.assertEqual(d[("gemini", m)], "excluded", m)
        for m in ("openai/gpt-oss-safeguard-20b", "whisper-large-v3", "canopylabs/orpheus-v1-english",
                  "meta-llama/llama-prompt-guard-2-22m"):
            self.assertEqual(d[("groq", m)], "excluded", m)

    def test_unknown_limits_or_tier_means_reported_not_used(self):
        d = self.decisions()
        self.assertEqual(d[("gemini", "gemini-3.5-flash")], "unrecognized")     # no limits recorded
        self.assertEqual(d[("gemini", "gemini-3.7-flash")], "unrecognized")
        self.assertEqual(d[("groq", "allam-2-7b")], "unrecognized")             # no tier rule
        self.assertNotIn("gemini-3.5-flash", [i.id for i in usable(infos())])

    def test_the_block_reason_is_shown(self):
        i = next(i for i in infos() if i.id == "gemini-3.8-flash")
        self.assertIn("503", i.reason)

    def test_limits_and_tiers(self):
        self.assertEqual(catalog.limits_for("gemini", "gemini-3.5-flash-lite"), {"rpm": 15, "tpm": 250_000, "rpd": 500})
        self.assertEqual(catalog.limits_for("gemini", "gemma-4-31b-it")["tpm"], 16_000)
        self.assertEqual(catalog.tier_for("gemini", "gemini-3.6-flash"), "large")
        self.assertEqual(catalog.tier_for("gemini", "gemma-4-31b-it"), "small")

    def test_chains(self):
        chains = build_chains(infos())
        s = [m for _, m in chains["summary"]]
        self.assertEqual(s[:3], ["gemini-3.5-flash-lite", "gemini-3.1-flash-lite", "gemini-2.5-flash-lite"])
        self.assertTrue(s.index("gemma-4-31b-it") > s.index("gemini-2.5-flash-lite"))   # Gemma after the Lite models
        self.assertEqual(s[-1], "openai/gpt-oss-20b")
        o = [m for _, m in chains["overview"]]
        self.assertEqual(o[:2], ["gemini-3.5-flash-lite", "gemini-3.1-flash-lite"])
        self.assertLess(o.index("gemini-3.1-flash-lite"), o.index("gemini-3.6-flash"))    # big models only as fallback
        self.assertIn("gemini-3.6-flash", o)
        self.assertEqual([m for _, m in chains["chat"]][0], "gemini-3.5-flash-lite")     # most room for code
        self.assertNotIn("gemini-3.8-flash", o)

    def test_report_lists_the_three_groups(self):
        text = report(infos())
        for word in ("USE (", "UNRECOGNIZED (", "EXCLUDED ("):
            self.assertIn(word, text)


if __name__ == "__main__":
    unittest.main()
