import unittest

from repoai import frontend_map as fm

CASES = [
    ("src/App.tsx", "TypeScript", "react"), ("src/util.ts", "TypeScript", "ts"), ("a/b.js", "JavaScript", "ts"),
    ("x/y.jsx", "JavaScript", "react"), ("tool.py", "Python", "ts"), ("main.go", "Go", "ts"), ("lib.rs", "Rust", "react"),
    ("style.css", "CSS", "react"), ("site.scss", "SCSS", "react"), ("index.html", "HTML", "react"),
    ("README.md", "Markdown", "react"), ("package.json", "Config", "config"), ("ci.yml", "Config", "config"),
    ("vite.config.ts", "TypeScript", "config"), ("tailwind.config.js", "JavaScript", "config"), ("Dockerfile", "Config", "react"),
    ("data.bin", "Other", "react"), ("run.sh", "Shell", "react"), ("q.sql", "SQL", "react"), ("App.vue", "Vue", "react"),
]


class MapperTests(unittest.TestCase):
    def test_language_and_node_type_table(self):
        for path, lang, ntype in CASES:
            self.assertEqual(fm.display_language(path), lang, path)
            self.assertEqual(fm.node_type(path), ntype, path)

    def test_language_breakdown(self):
        paths = ["a.py", "b.py", "c.ts", "tiny.rb", "package-lock.json", "x.min.js", "t.d.ts", "node_modules/z/i.js", "README.md"]
        sizes = {"a.py": 90_000, "b.py": 10_000, "c.ts": 30_000, "tiny.rb": 200}
        rows, langs = fm.language_breakdown(paths, sizes)
        self.assertEqual(sum(r["share"] for r in rows), 100)
        self.assertEqual([r["language"] for r in rows], ["Python", "TypeScript", "Other"])
        self.assertEqual(rows[0]["files"], 2)
        self.assertEqual(langs, {"Python": 2, "TypeScript": 1, "Ruby": 1})
        self.assertEqual(fm.language_breakdown(["README.md"], {}), ([], {}))

    def test_top_folders(self):
        paths = [f"d{i}/f{j}" for i in range(10) for j in range(10 - i)] + ["top.txt"]
        folders, extra = fm.top_folders(paths)
        self.assertEqual(len(folders), 8)
        self.assertEqual(folders[0], {"name": "d0", "fileCount": 10})
        self.assertEqual(extra, 3)                      # 10 folders plus (root) is 11, minus 8
        self.assertIn("(root)", [f["name"] for f in fm.top_folders(["a.txt"])[0]])

    def test_files_are_capped_with_root_and_key_files_first(self):
        paths = ["README.md", "package.json"] + [f"deep/{i}/{j}/f.ts" for i in range(20) for j in range(30)] + ["a/b/c/d/key.ts"]
        out = fm.choose_files(paths, {}, ["a/b/c/d/key.ts"])
        names = [f["path"] for f in out]
        self.assertEqual(len(out), 500)
        self.assertIn("README.md", names)
        self.assertIn("a/b/c/d/key.ts", names)
        self.assertEqual(names, sorted(names))
        self.assertEqual(set(out[0]), {"path", "name", "size", "type", "language"})

    def test_graph_is_small_and_consistent(self):
        edges = {(f"src/f{i}.ts", f"src/f{i + 1}.ts") for i in range(150)}
        g, indeg = fm.graph_data(edges, [{"path": "src/f10.ts", "reasons": []}])
        ids = {n["id"] for n in g["nodes"]}
        self.assertLessEqual(len(g["nodes"]), 60)
        self.assertTrue(all(l["source"] in ids and l["target"] in ids for l in g["links"]))
        self.assertTrue(all(n["type"] in ("react", "ts", "config") and 4 <= n["val"] <= 20 for n in g["nodes"]))
        g2, _ = fm.graph_data(set(), [{"path": "package.json", "reasons": []}])           # no edges: still shows files
        self.assertEqual(g2["links"], [])
        self.assertEqual(g2["nodes"][0]["id"], "package.json")

    def test_main_packages_prefer_declared(self):
        cfg = {"package.json": '{"dependencies": {"react": "^18"}}'}
        out = fm.main_packages({"a.ts": {"react", "lodash"}, "b.ts": {"react"}}, {"react": 2, "lodash": 1}, cfg)
        self.assertEqual(out, [{"name": "react", "importCount": 2, "usedIn": ["a.ts", "b.ts"], "manifest": "package.json"}])
        fallback = fm.main_packages({"a.ts": {"zod"}}, {"zod": 1}, {})
        self.assertEqual(fallback[0]["name"], "zod")

    def test_insights_use_real_evidence_files(self):
        paths = ["README.md", "pkg/core.py", "pkg/util.py", "docs/a.md"]
        ai = {"overview": {"purpose": "A sample.", "model": "M1", "checked": {},
                           "components": [{"name": "Package", "description": "Core code.", "paths": ["pkg"]},
                                          {"name": "Docs", "description": "Guides.", "paths": ["docs/a.md"]}],
                           "start_here": [{"path": "pkg/core.py", "reason": "Main."}]},
              "files": {"pkg/core.py": {"summary": "Core.", "role": "core logic", "key_names": ["run"], "model": "M1"}},
              "provenance": {"stages": {}}, "errors": []}
        ins = fm.insights_from_ai(ai, paths, {"pkg/util.py": 5}, "README.md")
        self.assertEqual(ins["modelLabel"], "M1")
        self.assertTrue(all(c["evidence"] in paths for c in ins["claims"]))
        self.assertEqual(ins["claims"][0], {"text": "A sample.", "evidence": "README.md"})
        self.assertEqual(ins["claims"][1]["evidence"], "pkg/util.py")                  # most imported file in the folder
        self.assertEqual(ins["folderDescriptions"], {"pkg": "Core code."})
        self.assertEqual(ins["fileDescriptions"]["pkg/core.py"]["keyNames"], ["run"])


if __name__ == "__main__":
    unittest.main()
