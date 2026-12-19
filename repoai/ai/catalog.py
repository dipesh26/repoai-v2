"""What we know about models, and the rules for using them.

Limits are copied by hand from your Google AI Studio and Groq dashboards (the Gemini API does not report them).
A model with no recorded limits is reported but NOT used. Update LIMITS_CHECKED_ON when you re-read the dashboards.
"""
LIMITS_CHECKED_ON = "2026-12-15"

GEMINI_LIMITS = {
    "gemini-3.5-flash-lite": {"rpm": 15, "tpm": 250_000, "rpd": 500},
    "gemini-3.1-flash-lite": {"rpm": 15, "tpm": 250_000, "rpd": 500},
    "gemini-2.5-flash-lite": {"rpm": 10, "tpm": 250_000, "rpd": 20},
    "gemini-3.6-flash": {"rpm": 5, "tpm": 250_000, "rpd": 20},
    "gemini-2.5-flash": {"rpm": 5, "tpm": 250_000, "rpd": 20},
}
GEMMA_PREFIX = "gemma-4-"
GEMMA_LIMITS = {"rpm": 30, "tpm": 16_000, "rpd": 14_400}
# On 17 Dec Groq reported 100 requests a day for gpt-oss-20b in a response header (1,000 on 14 Dec). The router now reads the real numbers from headers.
GROQ_LIMITS = {"rpm": 30, "tpm": 8_000, "rpd": 100}

# Models blocked on purpose, with the reason (decision 24).
BLOCKED = {
    "gemini-3.8-flash": "returned 503 'high demand' on this account",
}

# A model whose id contains any of these is never used (speech, images, live, guards, floating aliases, previews).
DENY_SUBSTRINGS = (
    "tts", "image", "live", "audio", "transcribe", "embed", "omni", "robotics", "computer-use", "guard",
    "safeguard", "whisper", "orpheus", "-latest", "preview", "imagen", "veo", "lyria", "deep-research", "aqa",
    "learnlm", "native",
)

# Order of preference inside a tier (earlier is tried first). Models not listed come after, by id.
PREFERENCE = [
    "gemini-3.5-flash-lite", "gemini-3.1-flash-lite", "gemini-2.5-flash-lite",
    "gemini-3.6-flash", "gemini-2.5-flash",
    "openai/gpt-oss-120b", "qwen/qwen3.8-27b", "openai/gpt-oss-20b",
]


def limits_for(provider, model_id):
    if provider == "gemini":
        if model_id.startswith(GEMMA_PREFIX):
            return dict(GEMMA_LIMITS)
        lim = GEMINI_LIMITS.get(model_id)
        return dict(lim) if lim else None
    if provider == "groq":
        return dict(GROQ_LIMITS)
    return None


def tier_for(provider, model_id):
    m = model_id.lower()
    if provider == "gemini":
        if "flash-lite" in m or m.startswith(GEMMA_PREFIX):
            return "small"
        if m.startswith("gemini-") and "flash" in m:
            return "large"
    if provider == "groq":
        if m == "openai/gpt-oss-20b":
            return "small"
        if m == "openai/gpt-oss-120b" or m.startswith("qwen/qwen3"):
            return "large"
    return None


def classify(provider, model_id):
    """Return (decision, tier, reason, limits). decision is use, excluded or unrecognized."""
    m = model_id.lower()
    if model_id in BLOCKED:
        return "excluded", None, "blocked: " + BLOCKED[model_id], None
    hit = next((s for s in DENY_SUBSTRINGS if s in m), None)
    if hit:
        return "excluded", None, f"name contains '{hit}'", None
    tier = tier_for(provider, model_id)
    if tier is None:
        return "unrecognized", None, "no tier rule matches this model", None
    limits = limits_for(provider, model_id)
    if limits is None:
        return "unrecognized", tier, "no limits recorded from the dashboard", None
    return "use", tier, "", limits


def rank(model_id):
    try:
        return (0, PREFERENCE.index(model_id), model_id)
    except ValueError:
        return (1, 0, model_id)
