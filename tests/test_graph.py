import unittest

from repoai.graph import language_counts, rank_key_files, readme_present, top_dirs, unsupported_counts


class GraphTests(unittest.TestCase):
    def test_manifest_then_most_imported(self):
        paths = ["README.md", "app/core.py", "app/util.py", "app/deep/x/y/z.py", "tests/helpers.py"]
        edges = {("app/core.py", "app/util.py"), ("app/deep/x/y/z.py", "app/util.py"), ("tests/helpers.py", "app/util.py"),
                 ("app/core.py", "tests/helpers.py")}
        ranked = [k["path"] for k in rank_key_files(paths, edges)]
        self.assertEqual(ranked[0], "README.md")
        self.assertLess(ranked.index("app/util.py"), ranked.index("tests/helpers.py"))
        self.assertNotIn("app/deep/x/y/z.py", ranked)  # imported by nobody, not a manifest

    def test_reasons_are_explained(self):
        ranked = rank_key_files(["main.py", "lib.py"], {("main.py", "lib.py")})
        reasons = {k["path"]: k["reasons"] for k in ranked}
        self.assertIn("entry-point name", reasons["main.py"])
        self.assertIn("imported by 1 file", reasons["lib.py"])

    def test_readme_detection_is_top_level_only(self):
        self.assertTrue(readme_present(["README.rst", "a.py"]))
        self.assertTrue(readme_present(["readme"]))
        self.assertFalse(readme_present(["docs/README.md", "a.py"]))

    def test_counts(self):
        self.assertEqual(language_counts(["a.py", "b.ts", "c.tsx", "d.md", "e.js"]),
                         {"python": 1, "typescript": 1, "tsx": 1, "javascript": 1})
        self.assertEqual(top_dirs(["a/x", "a/y", "b/z", "top.py"]), [["a", 2], ["b", 1]])

    def test_unsupported_languages_are_counted(self):
        got = unsupported_counts(["a.go", "b.go", "c.rs", "d.cc", "e.cpp", "f.py", "g.md"])
        self.assertEqual(got, {"Go": 2, "C++": 2, "Rust": 1})
        self.assertEqual(list(got)[0], "Go")


if __name__ == "__main__":
    unittest.main()
