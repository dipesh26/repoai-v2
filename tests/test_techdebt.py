import unittest

from repoai.techdebt import build_items, strongly_connected, to_markdown


class TechDebtTests(unittest.TestCase):
    def test_scc(self):
        adj = {"a": ["b"], "b": ["c"], "c": ["a"], "d": ["a"], "e": ["e2"], "e2": []}
        self.assertEqual(strongly_connected(sorted(adj), adj), [["a", "b", "c"]])

    def test_items(self):
        paths = ["package.json", "tsconfig.json", "src/a.ts", "src/b.ts", "src/big.ts", "src/c.ts"]
        sizes = {"src/big.ts": 200 * 1024}
        edges = {("src/a.ts", "src/b.ts"), ("src/b.ts", "src/a.ts"), ("src/c.ts", "src/a.ts")}
        broken = {"src/c.ts": [(3, "./gone")]}
        items, checks = build_items(paths, sizes, edges, broken, {"tsconfig.json": '{"compilerOptions": {"strict": false}}'})
        ids = {i["id"]: i for i in items}
        self.assertEqual(set(ids), {"td-circular", "td-broken-imports", "td-lockfile", "td-oversized", "td-no-tests", "td-strict"})
        self.assertEqual(ids["td-circular"]["affectedFiles"][0]["path"], "src/a.ts")
        self.assertEqual(ids["td-broken-imports"]["affectedFiles"][0], {"path": "src/c.ts", "line": 3, "detail": "imports './gone'"})
        self.assertEqual(ids["td-oversized"]["affectedFiles"][0]["size"], 200 * 1024)
        self.assertEqual(len(checks), 6)
        self.assertTrue(all(i["severity"] in ("critical", "warning", "info") for i in items))

    def test_clean_repo_has_no_items(self):
        items, _ = build_items(["package.json", "package-lock.json", "src/a.ts", "src/a.test.ts"], {}, set(), {}, {})
        self.assertEqual(items, [])
        self.assertEqual(to_markdown(items), "No technical debt issues detected.")

    def test_partial_scans_say_so(self):
        items, _ = build_items(["x.py"], {}, {("a", "b"), ("b", "a")}, {}, {}, partial=True)
        self.assertIn("not the whole repository", items[0]["description"])


if __name__ == "__main__":
    unittest.main()
