"""Find out which models a key can use, sort them with the rules in catalog.py, and build the stage chains."""
from dataclasses import dataclass

from . import catalog


@dataclass
class ModelInfo:
    provider: str
    id: str
    decision: str          # use, excluded, unrecognized
    tier: str = ""
    reason: str = ""
    limits: dict = None
    context: int = None


def discover(clients):
    """clients: {provider: client}. Returns a list of ModelInfo for every model the keys can see."""
    out = []
    for provider, client in clients.items():
        for m in client.list_models():
            decision, tier, reason, limits = catalog.classify(provider, m["id"])
            out.append(ModelInfo(provider, m["id"], decision, tier or "", reason, limits, m.get("context")))
    return out


def usable(infos):
    return sorted((i for i in infos if i.decision == "use"), key=lambda i: (i.provider != "gemini", catalog.rank(i.id)))


def build_chains(infos):
    """Order of models to try for each stage. Entries are (provider, model_id)."""
    by = {"gemini": {"small": [], "large": []}, "groq": {"small": [], "large": []}}
    for i in sorted((i for i in infos if i.decision == "use"), key=lambda i: catalog.rank(i.id)):
        by[i.provider][i.tier].append((i.provider, i.id))
    g, q = by["gemini"], by["groq"]
    lim = {(i.provider, i.id): (i.limits or {}) for i in infos}
    # Gemma (small, 16K tokens a minute) goes last among the small Gemini models.
    g["small"].sort(key=lambda p: p[1].startswith(catalog.GEMMA_PREFIX))
    main = [p for p in g["small"] if lim[p].get("rpd", 0) >= 100 and not p[1].startswith(catalog.GEMMA_PREFIX)]
    rest = [p for p in g["small"] if p not in main]
    return {
        "summary": main + rest + q["small"],
        # The big 20-a-day models are kept for testing and evaluation (decision 31), so the public overview
        # starts with the two 500-a-day Lite models and only falls back to the big ones.
        "overview": main + g["large"] + rest + q["large"],
        # The plain-language summary: larger models first, small ones when their daily quota is used up.
        "report": q["large"] + g["large"] + main + rest,
        # Gemini first: its per-minute limit is large enough for much more code. Groq is the fast backup.
        "chat": main + rest + q["large"] + q["small"],
        # The second opinion: start with a different model from the one that wrote the text.
        "check": rest + q["small"] + main + q["large"],
    }


def report(infos):
    lines = []
    for decision in ("use", "unrecognized", "excluded"):
        rows = [i for i in infos if i.decision == decision]
        lines.append(f"\n{decision.upper()} ({len(rows)})")
        for i in sorted(rows, key=lambda i: (i.provider, catalog.rank(i.id))):
            lim = ""
            if i.limits:
                lim = "  limits " + ", ".join(f"{k} {v:,}" for k, v in i.limits.items())
            why = f"  [{i.reason}]" if i.reason else ""
            lines.append(f"  {i.provider:7} {i.id:42} {i.tier:6}{lim}{why}")
    return "\n".join(lines)


def default_infos(providers):
    """Known good models, used if the live model list cannot be read. No network needed."""
    out = []
    for pid in catalog.PREFERENCE:
        provider = "gemini" if pid.startswith("gemini") else "groq"
        if provider not in providers:
            continue
        decision, tier, why, limits = catalog.classify(provider, pid)
        out.append(ModelInfo(provider, pid, decision, tier or "", why, limits))
    return out
