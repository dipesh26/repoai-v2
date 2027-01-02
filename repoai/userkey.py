"""A visitor's own AI key, sent with a request. All AI work for that request uses it, and never our keys.

The key lives only in memory while the request runs: it is not stored, cached or logged.
"""
import os
import re

from .ai.providers import GeminiClient, GroqClient
from .ai.router import Router
from .ai.store import MemoryStore
from .ai.catalog import limits_for

HEADERS = ("x-user-ai-provider", "x-user-ai-key", "x-user-ai-model")
STAGES = ("summary", "report", "overview", "chat")
DEFAULT_MODELS = {"gemini": ["gemini-3.5-flash-lite", "gemini-3.1-flash-lite"],
                  "groq": ["openai/gpt-oss-120b", "openai/gpt-oss-20b"],
                  "openai": ["gpt-4o-mini"]}
REJECTED = "Your own key did not work or has no quota left. Check it in Settings. RepoAI's key was not used."


class OpenAIClient(GroqClient):
    """Same request shape as Groq, except the name of the output limit."""
    provider = "openai"
    tokens_field = "max_completion_tokens"

    def __init__(self, key, base=None):
        super().__init__(key, base or os.environ.get("REPOAI_OPENAI_BASE", "https://api.openai.com/v1"))


CLIENTS = {"gemini": GeminiClient, "groq": GroqClient, "openai": OpenAIClient}


class BadUserKey(ValueError):
    pass


def from_headers(headers):
    """A Router that uses only the visitor's key, or None when no key was sent.

    A key that is sent but unusable raises: we never quietly fall back to our own keys.
    """
    provider, key, model = (headers.get(h, "").strip() for h in HEADERS)
    if not provider and not key:
        return None
    if (os.environ.get("ALLOW_USER_KEYS") == "0" or provider not in CLIENTS
            or not re.fullmatch(r"[\x21-\x7e]{10,300}", key)):
        raise BadUserKey("This key or provider cannot be used.")
    if model and not re.fullmatch(r"[\w./:-]{1,80}", model):
        model = ""
    models = list(dict.fromkeys(DEFAULT_MODELS[provider] + ([model] if model else [])))
    chains = {stage: [(provider, m) for m in models] for stage in STAGES}
    if provider == "gemini":                # the summary gets the larger model first, as with our own keys
        chains["report"] = [(provider, "gemini-3.6-flash")] + chains["report"]
        models = ["gemini-3.6-flash"] + models
    limits = {(provider, m): limits_for(provider, m) for m in models if limits_for(provider, m)}
    if provider == "groq":                  # small model for the file notes, large one for the summary and chat
        chains["summary"] = [(provider, "openai/gpt-oss-20b")] + [c for c in chains["summary"] if c[1] != "openai/gpt-oss-20b"]
    chains["check"] = list(reversed([(provider, m) for m in DEFAULT_MODELS[provider]]))   # not the writer, if possible
    router = Router({provider: CLIENTS[provider](key)}, chains, limits, MemoryStore())
    router.own_key = True
    return router
