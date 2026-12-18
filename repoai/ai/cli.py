"""Command line helper. Keys come from the environment variables GEMINI_API_KEY and GROQ_API_KEY.

  python -m repoai.ai.cli discover                       list models, sort them, show the stage chains (no quota used)
  python -m repoai.ai.cli probe gemini:ID groq:ID ...    one tiny call per model you name (1 request each)
"""
import argparse
import os
import sys
import time

from . import discovery
from .providers import AIError, GeminiClient, GroqClient, clean_key


def make_clients():
    clients = {}
    if clean_key(os.environ.get("GEMINI_API_KEY")):
        clients["gemini"] = GeminiClient(os.environ["GEMINI_API_KEY"])
    if clean_key(os.environ.get("GROQ_API_KEY")):
        clients["groq"] = GroqClient(os.environ["GROQ_API_KEY"])
    return clients


def cmd_discover(clients):
    infos = []
    for provider, client in clients.items():
        try:
            infos += discovery.discover({provider: client})
        except AIError as e:
            print(f"{provider}: could not list models ({e.message}) {e.excerpt}")
    print(discovery.report(infos))
    print("\nCHAINS (tried in this order)")
    for stage, chain in discovery.build_chains(infos).items():
        print(f"  {stage:9} " + " > ".join(m for _, m in chain))
    print("\nModels marked UNRECOGNIZED are reported but never used until they get a tier rule and recorded limits.")


def cmd_probe(clients, specs):
    for spec in specs:
        provider, _, model = spec.partition(":")
        client = clients.get(provider)
        if not client or not model:
            print(f"{spec}: use provider:model_id, and set the key for that provider")
            continue
        try:
            r = client.generate(model, "Reply with the single word OK.", 128)
            print(f"{spec}: ok in {r.seconds} s; reply={r.text.strip()[:30]!r}; finish={r.finish}; "
                  f"tokens in/out={r.prompt_tokens}/{r.completion_tokens}")
            if r.headers:
                print("   rate-limit headers:", r.headers)
        except AIError as e:
            print(f"{spec}: {type(e).__name__}: {e.message}; {e.excerpt}")
        time.sleep(0.5)


def main(argv=None):
    ap = argparse.ArgumentParser(prog="python -m repoai.ai.cli")
    sub = ap.add_subparsers(dest="cmd", required=True)
    sub.add_parser("discover")
    p = sub.add_parser("probe")
    p.add_argument("models", nargs="+")
    a = ap.parse_args(argv)
    clients = make_clients()
    if not clients:
        print("Set GEMINI_API_KEY and/or GROQ_API_KEY first.")
        return 2
    if a.cmd == "discover":
        cmd_discover(clients)
    else:
        cmd_probe(clients, a.models)
    return 0


if __name__ == "__main__":
    sys.exit(main())
