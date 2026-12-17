import json
import unittest

from repoai import pipeline
from repoai.config import ST_BUDGET, ST_LINK, ST_NOT_CODE, ST_NOT_IN_ARCHIVE, ST_PARSED, ST_TOO_LARGE
from repoai.extract import Extractor
from tests.helpers import SAMPLE_FILES, SHA, MockGitHub, sample


def run(mock, ref="HEAD", **kw):
    kw.setdefault("extractor", Extractor(allow_tree_sitter=False))
    return list(pipeline.analyze("o/r", ref, **kw))


def result_of(events):
    return next(e["result"] for e in events if e["event"] == "result")


class PipelineTests(unittest.TestCase):
    def test_event_order_and_pinned_commit(self):
        with sample() as m:
            events = run(m)
        kinds = [e["event"] for e in events]
        self.assertEqual(kinds, ["stage", "stage", "listed", "stage", "downloaded", "stage", "reading_start",
                                 "stage", "result", "done"])
        self.assertEqual(result_of(events)["commit"], SHA)
        self.assertTrue(all("t" in e for e in events))

    def test_commit_id_given_skips_the_commit_lookup(self):
        with sample() as m:
            run(m, ref=SHA)
            self.assertFalse(any("/commits/" in r for r in m.requests))
        with sample() as m:
            run(m, ref="HEAD")
            self.assertTrue(any("/commits/" in r for r in m.requests))

    def test_file_statuses_follow_the_git_list(self):
        with sample() as m:
            r = result_of(run(m))
        st = dict(zip(r["paths"], r["status"]))
        self.assertEqual(st["pkg/core.py"], ST_PARSED)
        self.assertEqual(st["big/huge.py"], ST_TOO_LARGE)
        self.assertEqual(st["generated/x.py"], ST_NOT_IN_ARCHIVE)   # in git, not in the archive
        self.assertEqual(st["link.py"], ST_LINK)
        self.assertEqual(st["README.md"], ST_NOT_CODE)
        self.assertIn("generated/x.py", r["paths"])                 # git list is the authority
        self.assertNotIn("vendor/sub", r["paths"])                  # submodule is not a file
        self.assertEqual(r["paths"], sorted(r["paths"]))

    def test_dependency_map_and_summaries(self):
        with sample() as m:
            r = result_of(run(m))
        ix = {p: i for i, p in enumerate(r["paths"])}
        edges = {tuple(e) for e in r["edges"]}
        self.assertIn((ix["pkg/core.py"], ix["pkg/util.py"]), edges)
        self.assertIn((ix["pkg/core.py"], ix["pkg/sub/mod.py"]), edges)
        self.assertIn((ix["web/src/index.ts"], ix["web/src/util.ts"]), edges)
        self.assertEqual(r["external"].get("requests"), 1)
        self.assertEqual(r["external"].get("react"), 1)
        self.assertIn("os", r["stdlib"])
        self.assertNotIn("lazy_only", json.dumps(r))                # function-body import is not counted
        self.assertEqual(r["key_files"][0]["path"], "README.md")
        self.assertEqual(r["languages"], {"python": 8, "typescript": 2})

    def test_notes_are_honest(self):
        with sample() as m:
            r = result_of(run(m))
        notes = " ".join(r["notes"])
        self.assertIn("not in the downloaded archive", notes)
        self.assertIn("over 256 KB", notes)
        self.assertIn("submodules", notes)
        self.assertIn("fallback parser", notes)
        self.assertNotIn("No README", notes)

    def test_missing_readme_note(self):
        files = {k: v for k, v in SAMPLE_FILES.items() if k != "README.md"}
        with MockGitHub(files) as m:
            r = result_of(run(m))
        self.assertTrue(any("No README" in n for n in r["notes"]))

    def test_truncated_file_list_marks_partial(self):
        with sample(truncated=True) as m:
            r = result_of(run(m))
        self.assertTrue(r["partial"])
        self.assertTrue(any("incomplete file list" in n for n in r["notes"]))

    def test_time_budget_gives_a_partial_result(self):
        class Clock:
            now = 0.0

            def __call__(self):
                return self.now

        clock = Clock()
        base = Extractor(allow_tree_sitter=False)

        class Slow:
            def extract(self, lang, data):
                clock.now += 10.0
                return base.extract(lang, data)

            def backend_for(self, lang):
                return base.backend_for(lang)

            def info(self):
                return base.info()

        with sample() as m:
            events = list(pipeline.analyze("o/r", "HEAD", budget_s=25, extractor=Slow(), clock=clock))
        r = result_of(events)
        self.assertTrue(r["partial"])
        self.assertGreater(r["status_counts"]["skipped_time_budget"], 0)
        self.assertTrue(any("time budget" in n for n in r["notes"]))
        self.assertIn(ST_BUDGET, r["status"])

    def test_unread_languages_are_reported(self):
        files = {"README.md": b"# r\n", "app.py": b"import os\n"}
        files.update({f"cmd/m{i}.go": b"package main\n" for i in range(30)})
        with MockGitHub(files) as m:
            r = result_of(run(m))
        self.assertEqual(r["unsupported"], {"Go": 30})
        self.assertTrue(any("30 files in other languages (Go 30)" in n for n in r["notes"]))

    def test_repo_with_nothing_readable_says_so_first(self):
        files = {"README.md": b"# r\n"}
        files.update({f"pkg/f{i}.go": b"package x\n" for i in range(5)})
        with MockGitHub(files) as m:
            r = result_of(run(m))
        self.assertTrue(r["notes"][0].startswith("No Python, JavaScript or TypeScript files were found"))
        self.assertEqual(r["edges"], [])

    def test_archive_size_is_reported(self):
        with sample() as m:
            r = result_of(run(m))
        self.assertIn("archive_mb", r["timings"])

    def test_missing_repo_is_a_clean_error(self):
        with sample() as m:
            events = list(pipeline.analyze("o/missing", "HEAD", extractor=Extractor(allow_tree_sitter=False)))
        self.assertEqual(events[-1]["event"], "error")
        self.assertEqual(events[-1]["code"], "not_found")
        self.assertNotIn("result", [e["event"] for e in events])


if __name__ == "__main__":
    unittest.main()
