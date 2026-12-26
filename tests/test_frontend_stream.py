import unittest

from repoai import frontend_stream, pipeline
from repoai.extract import Extractor
from tests.helpers import SAMPLE_FILES, SHA, MockGitHub
from tests.test_ai_tasks import Scripted, router_for

MONO = {
    "README.md": b"# mono\n",
    "package.json": b'{"name": "mono", "dependencies": {"react": "^18"}}',
    "apps/www/tsconfig.json": b'{"compilerOptions": {"paths": {"@/*": ["./src/*"]}}}',
    "apps/www/src/app.tsx": b'import { cn } from "@/lib/util";\nimport { Card } from "@acme/ui/card";\nimport React from "react";\nimport "./missing-file";\nexport default function App() {}\n',
    "apps/www/src/lib/util.ts": b"export function cn() {}\n",
    "packages/ui/package.json": b'{"name": "@acme/ui"}',
    "packages/ui/src/card.tsx": b"import React from 'react';\nexport function Card() {}\n",
    "packages/ui/src/index.ts": b"export * from './card';\n",
}
REQUIRED = ["id", "name", "fullName", "owner", "source", "description", "language", "mainLanguage", "hasReadme", "totalFiles",
            "languages", "languageBreakdown", "dependencies", "topFolders", "extraFolderCount", "startHere", "mainPackages",
            "files", "graphData", "artifacts", "techDebtItems", "analyzedAt"]


def run(files=MONO, **kw):
    router = kw.pop("router", None)
    mock_kw = kw.pop("mock", {})
    with MockGitHub(files, **mock_kw) as m:
        return list(pipeline.analyze("o/r", "HEAD", extractor=Extractor(allow_tree_sitter=False), emit="frontend", router=router, **kw))


def repo_of(events):
    return next(e["repo"] for e in events if e["event"] == "repo")


class FrontendStreamTests(unittest.TestCase):
    def test_events_and_stage_names(self):
        events = run()
        kinds = [e["event"] for e in events]
        self.assertNotIn("result", kinds)
        self.assertEqual(kinds[-2:], ["repo", "done"])
        out = [o for e in events for o in frontend_stream.translate(e)]
        stages = [o["stage"] for o in out if o["event"] == "stage"]
        self.assertEqual(stages, ["resolving_commit", "fetching_tree", "downloading_archive", "parsing_imports", "building_graph"])
        prog = [o for o in out if o["event"] == "progress"]
        self.assertEqual([p["stage"] for p in prog][:2], ["fetching_tree", "downloading_archive"])
        self.assertTrue(all("t" in o for o in out))

    def test_repo_has_every_required_field_with_the_right_types(self):
        r = repo_of(run())
        for k in REQUIRED:
            self.assertIn(k, r, k)
        self.assertEqual((r["id"], r["fullName"], r["owner"], r["name"], r["source"]), ("o/r", "o/r", "o", "r", "github"))
        self.assertEqual((r["stars"], r["forks"], r["license"], r["defaultBranch"]), (5, 2, "MIT", "main"))
        self.assertEqual((r["commitSha"], r["commitShortSha"]), (SHA, SHA[:7]))
        self.assertEqual(set(r["artifacts"]), {"summarize", "readme", "setup", "techdebt"})
        self.assertEqual(r["artifacts"]["readme"], "# mono\n")
        self.assertEqual(r["dependencies"], [])
        self.assertTrue(r["hasReadme"] and r["totalFiles"] == len(MONO))
        self.assertEqual(r["analyzedAt"][-1], "Z")

    def test_code_map_uses_real_imports_including_aliases_and_workspaces(self):
        r = repo_of(run())
        links = {(l["source"], l["target"]) for l in r["graphData"]["links"]}
        self.assertIn(("apps/www/src/app.tsx", "apps/www/src/lib/util.ts"), links)               # tsconfig alias
        self.assertIn(("apps/www/src/app.tsx", "packages/ui/src/card.tsx"), links)               # workspace package
        self.assertIn(("packages/ui/src/index.ts", "packages/ui/src/card.tsx"), links)           # relative re-export
        self.assertTrue(all(n["type"] in ("react", "ts", "config") for n in r["graphData"]["nodes"]))

    def test_packages_start_here_and_tech_debt(self):
        r = repo_of(run())
        self.assertEqual(r["mainPackages"][0]["name"], "react")
        self.assertEqual((r["mainPackages"][0]["importCount"], r["mainPackages"][0]["manifest"]), (2, "package.json"))
        self.assertEqual(r["startHere"][0]["path"], "README.md")
        ids = {i["id"]: i for i in r["techDebtItems"]}
        self.assertEqual(ids["td-broken-imports"]["affectedFiles"][0],
                         {"path": "apps/www/src/app.tsx", "line": 4, "detail": "imports './missing-file'"})
        self.assertIn("td-lockfile", ids)
        self.assertIn("Circular imports", r["techDebtChecks"])
        self.assertTrue(all(set(i) >= {"id", "severity", "title", "description"} for i in r["techDebtItems"]))

    def test_raw_files_and_analysis_block(self):
        r = repo_of(run())
        self.assertIn("README.md", r["rawFiles"])
        self.assertIn("package.json", r["rawFiles"])
        self.assertIn("apps/www/src/app.tsx", r["rawFiles"])                                       # key source file for env scans
        a = r["analysis"]
        self.assertEqual((a["filesTotal"], a["partial"]), (len(MONO), False))
        self.assertGreaterEqual(a["filesRead"], 4)

    def test_insights_event_follows_the_repo_event(self):
        events = run(router=router_for(Scripted()))
        kinds = [e["event"] for e in events]
        self.assertLess(kinds.index("repo"), kinds.index("insights"))
        self.assertEqual(kinds[-1], "done")
        ins = next(e["insights"] for e in events if e["event"] == "insights")
        paths = set(repo_of(events)["rawFiles"]) | {f["path"] for f in repo_of(events)["files"]}
        self.assertTrue(all(c["evidence"] in paths for c in ins["claims"]))
        self.assertEqual(ins["modelLabel"], "M1")
        out = [o for e in events for o in frontend_stream.translate(e)]
        self.assertIn("describing_files", [o["stage"] for o in out if o["event"] == "stage"])
        self.assertIn("writing_overview", [o["stage"] for o in out if o["event"] == "stage"])

    def test_empty_repository_by_http_409(self):
        events = run({}, mock={"empty": True})
        self.assertEqual([e["event"] for e in events][-1], "error")
        self.assertEqual((events[-1]["code"], events[-1]["message"]), ("empty_repo", "This repository has no files."))

    def test_empty_repository_by_zero_files(self):
        events = run({})
        self.assertEqual((events[-1]["event"], events[-1]["code"]), ("error", "empty_repo"))
        self.assertNotIn("repo", [e["event"] for e in events])

    def test_a_tiny_repo_with_size_zero_is_analyzed(self):
        events = run({"README.md": b"# hi\n"}, mock={"size_field": 0})          # GitHub's size field says 0; the file list says 1
        self.assertEqual(events[-1]["event"], "done")
        self.assertEqual(repo_of(events)["totalFiles"], 1)

    def test_translate_drops_internal_events(self):
        self.assertEqual(frontend_stream.translate({"event": "served"}), [])
        self.assertEqual(frontend_stream.translate({"event": "ai_error", "message": "x", "t": 1})[0]["event"], "insights_error")


if __name__ == "__main__":
    unittest.main()
