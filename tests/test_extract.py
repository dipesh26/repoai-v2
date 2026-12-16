import unittest

from repoai.extract import Extractor, fallback_extract

PY = b"""from __future__ import annotations
import os, sys as system
from . import sibling
from ..pkg import thing
from pkg.sub import (a,
    b)
try:
    import ujson
except ImportError:
    import json
if TYPE_CHECKING:
    from typing import Any


def f():
    import lazy_inside


class C:
    import inside_class

    def m(self):
        pass

    async def am(self):
        pass


async def g():
    pass
"""

JS = b"""import React from 'react';
import { a, b } from "./util";
import type { T } from '../types';
import './side-effect.css';
import {
  one,
  two,
} from './multi';
export * from './reexport';
export { x } from './x';
const lazy = require('not-counted');
export function foo() {}
export default class Bar {}
interface I {}
export type Alias<T> = T | null;
enum E { A }
"""


def imports(facts):
    return [(i.module, i.level, i.names) for i in facts.imports]


class FallbackExtractTests(unittest.TestCase):
    def test_python_imports(self):
        got = imports(fallback_extract("python", PY))
        self.assertEqual(got, [
            ("os", 0, ()), ("sys", 0, ()), ("", 1, ("sibling",)), ("pkg", 2, ("thing",)),
            ("pkg.sub", 0, ("a", "b")), ("ujson", 0, ()), ("json", 0, ()), ("typing", 0, ("Any",)),
        ])

    def test_python_ignores_function_and_class_body_imports(self):
        mods = [m for m, _, _ in imports(fallback_extract("python", PY))]
        self.assertNotIn("lazy_inside", mods)
        self.assertNotIn("inside_class", mods)
        self.assertNotIn("__future__", mods)

    def test_python_symbols(self):
        syms = [(s.kind, s.name, s.parent) for s in fallback_extract("python", PY).symbols]
        self.assertEqual(syms, [("function", "f", ""), ("class", "C", ""), ("method", "m", "C"),
                                ("method", "am", "C"), ("function", "g", "")])

    def test_python_syntax_error_is_flagged_not_fatal(self):
        f = fallback_extract("python", b"def broken(:\n  pass\n")
        self.assertTrue(f.syntax_error)
        self.assertEqual(f.imports, [])

    def test_js_specifiers(self):
        mods = [i.module for i in fallback_extract("typescript", JS).imports]
        self.assertEqual(mods, ["react", "./util", "../types", "./side-effect.css", "./multi", "./reexport", "./x"])

    def test_js_symbols(self):
        names = [(s.kind, s.name) for s in fallback_extract("typescript", JS).symbols]
        self.assertEqual(sorted(names), sorted([("function", "foo"), ("class", "Bar"), ("interface", "I"),
                                                ("type", "Alias"), ("enum", "E")]))

    def test_extractor_without_tree_sitter_reports_fallback(self):
        ex = Extractor(allow_tree_sitter=False)
        self.assertEqual(ex.backend_for("python"), "fallback")
        self.assertEqual(ex.info()["parsers"]["tsx"], "fallback")
        self.assertEqual(imports(ex.extract("python", b"import os\n")), [("os", 0, ())])


if __name__ == "__main__":
    unittest.main()
