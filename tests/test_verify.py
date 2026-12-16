import unittest

from repoai import pipeline
from repoai.extract import Extractor
from repoai.verify import RepoIndex, verify_all, verify_claim
from tests.helpers import sample


def build_index():
    with sample() as m:
        events = list(pipeline.analyze("o/r", "HEAD", extractor=Extractor(allow_tree_sitter=False)))
    return RepoIndex.from_result(next(e["result"] for e in events if e["event"] == "result"))


INDEX = build_index()

FAKE = [
    {"type": "file_exists", "path": "pkg/does_not_exist.py"},
    {"type": "file_exists", "path": "PKG/core.py"},                                  # wrong case
    {"type": "symbol_exists", "path": "pkg/core.py", "name": "invented_function"},   # real file, invented name
    {"type": "symbol_exists", "path": "pkg/util.py", "name": "run"},                 # real name, wrong file
    {"type": "symbol_exists", "path": "nope/core.py", "name": "run"},                # file missing
    {"type": "imports", "src": "pkg/util.py", "target": "pkg/core.py"},              # reversed direction
    {"type": "imports", "src": "pkg/core.py", "target": "numpy"},                    # package not imported
    {"type": "imports", "src": "pkg/core.py", "target": "lazy_only"},                # function-body import
    {"type": "imports", "src": "ghost.py", "target": "os"},
]
REAL = [
    {"type": "file_exists", "path": "pkg/core.py"},
    {"type": "file_exists", "path": "generated/x.py"},                               # in git, not read
    {"type": "symbol_exists", "path": "pkg/core.py", "name": "run", "kind": "function"},
    {"type": "symbol_exists", "path": "pkg/core.py", "name": "Core.go"},
    {"type": "symbol_exists", "path": "pkg/core.py", "name": "go"},
    {"type": "imports", "src": "pkg/core.py", "target": "pkg/util.py"},
    {"type": "imports", "src": "pkg/core.py", "target": "requests"},
]


class VerifyTests(unittest.TestCase):
    def test_every_seeded_fake_claim_is_rejected(self):
        for r in verify_all(FAKE, INDEX):
            self.assertEqual(r["status"], "rejected", r)

    def test_real_claims_are_verified(self):
        for r in verify_all(REAL, INDEX):
            self.assertEqual(r["status"], "verified", r)

    def test_path_variants_are_normalized(self):
        for p in ("./pkg/core.py", "pkg\\core.py", "/pkg/core.py", " pkg/core.py "):
            self.assertEqual(verify_claim({"type": "file_exists", "path": p}, INDEX)[0], "verified", p)

    def test_malformed_claims_are_unchecked_and_never_verified(self):
        for c in ("text", None, {}, {"type": "mystery"}, {"type": "symbol_exists", "path": "pkg/core.py"},
                  {"type": "imports", "src": "pkg/core.py"}):
            self.assertEqual(verify_claim(c, INDEX)[0], "unchecked", c)

    def test_kind_must_match_when_given(self):
        self.assertEqual(verify_claim({"type": "symbol_exists", "path": "pkg/core.py", "name": "Core", "kind": "function"}, INDEX)[0], "rejected")


if __name__ == "__main__":
    unittest.main()
