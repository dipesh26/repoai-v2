import unittest

from repoai.verify import RepoIndex, verify_claim
from repoai.extract import Facts, Symbol


def index():
    paths = ["README.md", "pkg/core.py", "pkg/util.py", "web/src/index.ts", "docs/guide.md"]
    facts = {"pkg/core.py": Facts(symbols=[Symbol("run", "function", 3), Symbol("Core", "class", 9), Symbol("go", "method", 10, "Core")]),
             "pkg/util.py": Facts(symbols=[Symbol("helper", "function", 1)])}
    return RepoIndex.from_facts(paths, facts, {("pkg/core.py", "pkg/util.py")}, {"pkg/core.py": {"requests"}})


IDX = index()


class NameCheckTests(unittest.TestCase):
    def test_real_names_are_verified(self):
        for t in ("pkg/core.py", "pkg", "pkg/", "core.py", "run", "Core", "Core.go", "go()", "helper", "requests", "os",
                  "web/src", "core", "pkg.util", "util.helper", "requests.get"):
            self.assertEqual(IDX.token_status(t), "verified", t)

    def test_invented_names_are_rejected(self):
        for t in ("pkg/missing.py", "ghost_function", "nopkg", "missing.py", "pkg.nothing.deeper", "other/dir/file.ts"):
            self.assertEqual(IDX.token_status(t), "rejected", t)

    def test_things_that_are_not_names_are_ignored(self):
        for t in ("pip install x", "x = 1", "True", "None", "self", "", "a b c"):
            self.assertEqual(IDX.token_status(t), "ignored", t)

    def test_sentences_with_a_bad_name_are_removed_and_counted(self):
        text, st = IDX.clean_text("It starts in `run`. It also uses `ghost_engine` heavily. Plain sentence here.")
        self.assertEqual(text, "It starts in `run`. Plain sentence here.")
        self.assertEqual((st["names_verified"], st["names_rejected"], st["sentences_removed"]), (1, 1, 1))

    def test_dir_exists_claim(self):
        self.assertEqual(verify_claim({"type": "dir_exists", "path": "pkg"}, IDX)[0], "verified")
        self.assertEqual(verify_claim({"type": "dir_exists", "path": "web/src/"}, IDX)[0], "verified")
        self.assertEqual(verify_claim({"type": "dir_exists", "path": "nope"}, IDX)[0], "rejected")
        self.assertEqual(verify_claim({"type": "dir_exists", "path": "pkg/core.py"}, IDX)[0], "rejected")   # a file, not a folder


if __name__ == "__main__":
    unittest.main()
