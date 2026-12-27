"""Go reading and linking, and what is (not) claimed about very small repositories."""
import unittest
from unittest import mock

from repoai import frontend_map, pipeline, techdebt
from repoai.extract import Extractor
from repoai.resolve import PathIndex
from tests.helpers import MockGitHub

SOURCE = b'''package api

import (
    "fmt"
    alias "example.com/app/pkg/util"
    _ "github.com/a/b/c"
)
import "k8s.io/api/core"

type Server struct{}
type List[T any] []T

func New() *Server { return nil }
func (s *Server) Run() {}
func (l List[T]) Len() int { return 0 }
'''


class GoExtract(unittest.TestCase):
    def test_both_parsers_agree(self):
        for extractor in (Extractor(), Extractor(allow_tree_sitter=False)):
            facts = extractor.extract("go", SOURCE)
            self.assertEqual([i.module for i in facts.imports],
                             ["fmt", "example.com/app/pkg/util", "github.com/a/b/c", "k8s.io/api/core"])
            self.assertEqual({s.name for s in facts.symbols}, {"Server", "List", "New", "Run", "Len"})


class GoLink(unittest.TestCase):
    paths = ["go.mod", "cmd/main.go", "pkg/util/a.go", "pkg/util/util.go", "pkg/util/a_test.go",
             "staging/api/go.mod", "staging/api/core/doc.go", "staging/api/core/types.go"]
    config = {"go.mod": "module example.com/app\n\nreplace (\n\tk8s.io/api => ./staging/api\n)\n",
              "staging/api/go.mod": "module k8s.io/api\n"}

    def test_imports_point_to_the_main_file_of_the_folder(self):
        index = PathIndex(self.paths, self.config)
        go = lambda spec: index.resolve_go("cmd/main.go", spec)
        self.assertEqual(go("example.com/app/pkg/util"), [("internal", "pkg/util/util.go")])
        self.assertEqual(go("k8s.io/api/core"), [("internal", "staging/api/core/types.go")])
        self.assertEqual(go("fmt"), [("stdlib", "fmt")])
        self.assertEqual(go("github.com/a/b/c"), [("external", "github.com/a/b")])
        self.assertEqual(go("example.com/app/gone")[0][0], "unresolved")
        self.assertEqual(go("C"), [])

    def test_whole_pipeline_draws_the_edge(self):
        files = {"go.mod": b"module example.com/app\n", "cmd/main.go": b'package main\nimport "example.com/app/pkg/util"\n',
                 "pkg/util/util.go": b"package util\n"}
        with MockGitHub(files) as m:
            events = list(pipeline.analyze("o/r", "HEAD", emit="frontend"))
        repo = next(e for e in events if e["event"] == "repo")["repo"]
        self.assertIn({"source": "cmd/main.go", "target": "pkg/util/util.go"}, repo["graphData"]["links"])


class SmallRepo(unittest.TestCase):
    def test_readme_only_repo_gets_no_ai_claims_and_no_test_warning(self):
        class Untouchable:
            def __getattr__(self, name):
                raise AssertionError("no model may be called")

        with MockGitHub({"README.md": b"# Hello\n"}) as m:
            events = list(pipeline.analyze("o/r", "HEAD", emit="frontend", router=Untouchable()))
        insights = next(e for e in events if e["event"] == "insights")["insights"]
        self.assertEqual(insights["claims"], [])
        repo = next(e for e in events if e["event"] == "repo")["repo"]
        self.assertEqual(repo["techDebtItems"], [])

    def test_purpose_and_document_only_components_are_not_claims(self):
        ai = {"overview": {"purpose": "Makes things fast.", "model": "m", "start_here": [], "checked": {},
                           "components": [{"name": "README.md", "description": "The manifest.", "paths": ["README.md"]},
                                          {"name": "Core", "description": "The code.", "paths": ["src"]}]}}
        out = frontend_map.insights_from_ai(ai, ["README.md", "src/a.py"], {}, "README.md")
        self.assertEqual([c["text"] for c in out["claims"]], ["Core: The code."])

    def test_code_without_tests_is_still_reported(self):
        items, _ = techdebt.build_items(["main.py"], {"main.py": 1}, set(), {}, {})
        self.assertEqual([i["id"] for i in items], ["td-no-tests"])


class FasterReading(unittest.TestCase):
    def test_go_head_parse_matches_the_full_parse(self):
        extractor = Extractor()
        source = (b'package a\n\nimport (\n\t"x/y" // (note)\n)\n\nfunc F() {\n\ts := `\nimport "fake/one"\n`\n}\n')
        facts = extractor.extract("go", source)
        self.assertEqual([i.module for i in facts.imports], ["x/y"])
        self.assertEqual([(s.name, s.line) for s in facts.symbols], [("F", 7)])
        commented = b'package a\n/*\nfunc old()\n*/\nimport "x/z"\nfunc G() {}\n'
        self.assertEqual([i.module for i in extractor.extract("go", commented).imports], ["x/z"])

    def test_big_repositories_skip_vendor_and_test_data(self):
        files = {"go.mod": b"module m\n", "a.go": b"package a\n", "vendor/x/x.go": b"package x\n",
                 "p/testdata/t.go": b"package t\n"}
        with mock.patch.object(pipeline, "BIG_REPO_FILES", 2), MockGitHub(files) as m:
            events = list(pipeline.analyze("o/r", "HEAD", emit="frontend"))
        repo = next(e for e in events if e["event"] == "repo")["repo"]
        self.assertEqual(repo["analysis"]["filesRead"], 1)
        self.assertTrue(any("not read" in n for n in repo["analysis"]["notes"]))
