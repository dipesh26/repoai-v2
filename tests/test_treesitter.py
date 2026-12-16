"""Cross-check of tree-sitter against the fallback parser. Runs only where tree-sitter is installed."""
import unittest

from repoai.extract import fallback_extract
from tests.test_extract import JS, PY

try:
    from repoai.extract import TreeSitterBackend
    TS = TreeSitterBackend()
except Exception:
    TS = None


def imp(f):
    return [(i.module, i.level, i.names) for i in f.imports]


def sym(f, with_methods=True):
    return [(s.kind, s.name, s.parent) for s in f.symbols if with_methods or s.kind != "method"]


@unittest.skipUnless(TS, "tree-sitter is not installed")
class TreeSitterTests(unittest.TestCase):
    def test_python_imports_match_the_fallback(self):
        self.assertEqual(imp(TS.extract("python", PY)), imp(fallback_extract("python", PY)))

    def test_python_symbols_match_the_fallback(self):
        self.assertEqual(sym(TS.extract("python", PY)), sym(fallback_extract("python", PY)))

    def test_python_decorated_definitions(self):
        src = b"import functools\n\n@functools.cache\ndef cached():\n    pass\n\n@dataclass\nclass D:\n    @property\n    def p(self):\n        return 1\n"
        got = sym(TS.extract("python", src))
        self.assertEqual(got, [("function", "cached", ""), ("class", "D", ""), ("method", "p", "D")])

    def test_python_syntax_error_flag(self):
        self.assertTrue(TS.extract("python", b"def broken(:\n  pass\n").syntax_error)
        self.assertFalse(TS.extract("python", PY).syntax_error)

    def test_typescript_imports_match_the_fallback(self):
        if not TS.supports("typescript"):
            self.skipTest("typescript grammar not available")
        self.assertEqual([i.module for i in TS.extract("typescript", JS).imports],
                         [i.module for i in fallback_extract("typescript", JS).imports])

    def test_typescript_top_level_symbols_match_the_fallback(self):
        if not TS.supports("typescript"):
            self.skipTest("typescript grammar not available")
        a = sorted(sym(TS.extract("typescript", JS), False))
        b = sorted(sym(fallback_extract("typescript", JS), False))
        self.assertEqual([(k, n) for k, n, _ in a], [(k, n) for k, n, _ in b])

    def test_every_language_loads(self):
        self.assertEqual(TS.errors, {}, TS.errors)


if __name__ == "__main__":
    unittest.main()
