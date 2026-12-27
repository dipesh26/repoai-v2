"""Read imports and top-level symbols from source files.

Meaning of "imports" (the same for both backends, so they can be compared):
  Python: import statements reachable without entering a function or class body
          (module level, and inside if/try/with/for/while at module level).
  JavaScript and TypeScript: static `import ... from`, `import 'x'` and `export ... from`
          at the top level of the file.
Meaning of "symbols": top-level functions and classes (plus methods of those classes) for Python;
  top-level functions, classes, interfaces, type aliases and enums (plus class methods) for JS and TS.

Backends: tree-sitter (preferred) and a pure-Python fallback (the `ast` module for Python, regular
expressions for JS and TS). The result records which backend handled each language.
"""
import ast
import re
from dataclasses import dataclass, field
from importlib import metadata

from .config import MAX_SYMBOLS_PER_FILE


@dataclass
class ImportRef:
    module: str          # python: dotted module without leading dots; js/ts: the specifier as written
    level: int = 0       # python relative import level (number of leading dots)
    names: tuple = ()    # python `from x import a, b` names
    line: int = 0


@dataclass
class Symbol:
    name: str
    kind: str            # function, class, method, interface, type, enum
    line: int
    parent: str = ""


@dataclass
class Facts:
    imports: list = field(default_factory=list)
    symbols: list = field(default_factory=list)
    syntax_error: bool = False
    lines: int = 0


# ---------------------------------------------------------------- fallback backend
def _py_fallback(data):
    text = data.decode("utf-8", "replace")
    lines = text.count("\n") + 1
    try:
        tree = ast.parse(text)
    except (SyntaxError, ValueError, RecursionError, MemoryError):
        return Facts(syntax_error=True, lines=lines)
    imports, symbols = [], []

    def visit(body):
        for st in body:
            if isinstance(st, ast.Import):
                for a in st.names:
                    imports.append(ImportRef(a.name, 0, (), st.lineno))
            elif isinstance(st, ast.ImportFrom):
                if st.module == "__future__":
                    continue
                imports.append(ImportRef(st.module or "", st.level or 0, tuple(a.name for a in st.names), st.lineno))
            elif isinstance(st, (ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef)):
                continue
            else:
                for attr in ("body", "orelse", "finalbody"):
                    val = getattr(st, attr, None)
                    if isinstance(val, list):
                        visit(val)
                for h in getattr(st, "handlers", []) or []:
                    visit(h.body)
                for c in getattr(st, "cases", []) or []:
                    visit(c.body)

    visit(tree.body)
    for st in tree.body:
        if isinstance(st, (ast.FunctionDef, ast.AsyncFunctionDef)):
            symbols.append(Symbol(st.name, "function", st.lineno))
        elif isinstance(st, ast.ClassDef):
            symbols.append(Symbol(st.name, "class", st.lineno))
            for m in st.body:
                if isinstance(m, (ast.FunctionDef, ast.AsyncFunctionDef)):
                    symbols.append(Symbol(m.name, "method", m.lineno, st.name))
    imports.sort(key=lambda i: i.line)
    return Facts(imports, symbols[:MAX_SYMBOLS_PER_FILE], False, lines)


_JS_IMPORT = re.compile(
    r"""^[ \t]*(?:import\s+(?:type\s+)?(?:[^'";]*?\s+from\s+)?|export\s+(?:type\s+)?(?:\*(?:\s+as\s+\w+)?|\{[^}]*\})\s+from\s+)(['"])([^'"\n]+)\1""",
    re.M | re.S,
)
_JS_SYMBOLS = [
    ("function", re.compile(r"^[ \t]*(?:export\s+)?(?:default\s+)?(?:async\s+)?function\s*\*?\s*([A-Za-z_$][\w$]*)", re.M)),
    ("class", re.compile(r"^[ \t]*(?:export\s+)?(?:default\s+)?(?:abstract\s+)?class\s+([A-Za-z_$][\w$]*)", re.M)),
    ("interface", re.compile(r"^[ \t]*(?:export\s+)?interface\s+([A-Za-z_$][\w$]*)", re.M)),
    ("type", re.compile(r"^[ \t]*(?:export\s+)?type\s+([A-Za-z_$][\w$]*)\s*(?:<[^=]*>)?\s*=", re.M)),
    ("enum", re.compile(r"^[ \t]*(?:export\s+)?(?:const\s+)?enum\s+([A-Za-z_$][\w$]*)", re.M)),
]


def _js_fallback(data):
    text = data.decode("utf-8", "replace")
    imports, symbols = [], []
    for m in _JS_IMPORT.finditer(text):
        imports.append(ImportRef(m.group(2), 0, (), text.count("\n", 0, m.start()) + 1))
    for kind, rx in _JS_SYMBOLS:
        for m in rx.finditer(text):
            symbols.append(Symbol(m.group(1), kind, text.count("\n", 0, m.start()) + 1))
    symbols.sort(key=lambda s: s.line)
    return Facts(imports, symbols[:MAX_SYMBOLS_PER_FILE], False, text.count("\n") + 1)


_GO_IMPORT = re.compile(r'''^import\s*(?:\(([^)]*)\)|(?:[\w.]+\s+)?"([^"\n]+)")''', re.M)
_GO_SYMBOLS = [("function", re.compile(r"^func\s+([A-Za-z_]\w*)", re.M)),
               ("method", re.compile(r"^func\s*\([^)]*\)\s*([A-Za-z_]\w*)", re.M)),
               ("type", re.compile(r"^type\s+([A-Za-z_]\w*)", re.M))]


def _go_fallback(data):
    text = data.decode("utf-8", "replace")
    imports, symbols = [], []
    for m in _GO_IMPORT.finditer(text):
        line = text.count("\n", 0, m.start()) + 1
        if m.group(2):
            imports.append(ImportRef(m.group(2), 0, (), line))
        else:
            for offset, row in enumerate(m.group(1).split("\n")):
                hit = re.match(r'''\s*(?:[\w.]+\s+)?"([^"]+)"''', row)
                if hit:
                    imports.append(ImportRef(hit.group(1), 0, (), line + offset))
    for kind, rx in _GO_SYMBOLS:
        for m in rx.finditer(text):
            symbols.append(Symbol(m.group(1), kind, text.count("\n", 0, m.start()) + 1))
    symbols.sort(key=lambda s: s.line)
    return Facts(imports, symbols[:MAX_SYMBOLS_PER_FILE], False, text.count("\n") + 1)


def fallback_extract(lang, data):
    if lang == "go":
        return _go_fallback(data)
    return _py_fallback(data) if lang == "python" else _js_fallback(data)


# ---------------------------------------------------------------- tree-sitter backend
PY_CONTAINERS = {"module", "block", "if_statement", "elif_clause", "else_clause", "try_statement",
                 "except_clause", "except_group_clause", "finally_clause", "with_statement",
                 "for_statement", "while_statement", "match_statement", "case_clause"}
PY_IMPORTS = {"import_statement", "import_from_statement"}
JS_DECL_KIND = {"function_declaration": "function", "generator_function_declaration": "function",
                "class_declaration": "class", "abstract_class_declaration": "class",
                "interface_declaration": "interface", "type_alias_declaration": "type", "enum_declaration": "enum"}
JS_FUNC_VALUES = {"arrow_function", "function_expression", "function", "generator_function"}


def _text(node):
    return node.text.decode("utf-8", "replace") if node is not None else ""


def _statement_imports(text, line):
    """Turn the text of one import statement into ImportRef objects using Python's own parser."""
    try:
        tree = ast.parse(text)
    except (SyntaxError, ValueError):
        return []
    out = []
    for st in tree.body:
        ln = line + st.lineno - 1
        if isinstance(st, ast.Import):
            out += [ImportRef(a.name, 0, (), ln) for a in st.names]
        elif isinstance(st, ast.ImportFrom) and st.module != "__future__":
            out.append(ImportRef(st.module or "", st.level or 0, tuple(a.name for a in st.names), ln))
    return out


class TreeSitterBackend:
    LANGS = ("python", "javascript", "typescript", "tsx", "go")

    def __init__(self):
        from tree_sitter import Language, Parser  # raises ImportError if not installed
        self._Language, self._Parser = Language, Parser
        self.parsers, self.errors = {}, {}
        for lang in self.LANGS:
            try:
                self.parsers[lang] = self._build(lang)
            except Exception as e:
                self.errors[lang] = f"{type(e).__name__}: {str(e)[:120]}"
        if not self.parsers:
            raise ImportError("no tree-sitter grammar could be loaded: " + str(self.errors))

    def _build(self, lang):
        if lang == "python":
            import tree_sitter_python as m
            lang_obj = m.language()
        elif lang == "javascript":
            import tree_sitter_javascript as m
            lang_obj = m.language()
        elif lang == "go":
            import tree_sitter_go as m
            lang_obj = m.language()
        elif lang == "typescript":
            import tree_sitter_typescript as m
            lang_obj = m.language_typescript()
        else:
            import tree_sitter_typescript as m
            lang_obj = m.language_tsx()
        return self._Parser(self._Language(lang_obj))

    def supports(self, lang):
        return lang in self.parsers

    def versions(self):
        out = {}
        for pkg in ("tree-sitter", "tree-sitter-python", "tree-sitter-javascript", "tree-sitter-typescript", "tree-sitter-go"):
            try:
                out[pkg] = metadata.version(pkg)
            except Exception:
                out[pkg] = "not installed"
        return out

    def extract(self, lang, data):
        root = self.parsers[lang].parse(data).root_node
        facts = {"python": _py_ts, "go": _go_ts}.get(lang, _js_ts)(root)
        facts.syntax_error = bool(getattr(root, "has_error", False))
        facts.lines = data.count(b"\n") + 1
        return facts


def _py_ts(root):
    imports, stack = [], [root]
    while stack:
        node = stack.pop()
        for ch in node.children:
            if ch.type in PY_IMPORTS:
                imports += _statement_imports(_text(ch), ch.start_point[0] + 1)
            elif ch.type in PY_CONTAINERS:
                stack.append(ch)
    imports.sort(key=lambda i: i.line)
    symbols = []
    for ch in root.children:
        d = ch.child_by_field_name("definition") if ch.type == "decorated_definition" else ch
        if d is None:
            continue
        if d.type == "function_definition":
            symbols.append(Symbol(_text(d.child_by_field_name("name")), "function", d.start_point[0] + 1))
        elif d.type == "class_definition":
            cname = _text(d.child_by_field_name("name"))
            symbols.append(Symbol(cname, "class", d.start_point[0] + 1))
            body = d.child_by_field_name("body")
            for m in (body.children if body is not None else []):
                dd = m.child_by_field_name("definition") if m.type == "decorated_definition" else m
                if dd is not None and dd.type == "function_definition":
                    symbols.append(Symbol(_text(dd.child_by_field_name("name")), "method", dd.start_point[0] + 1, cname))
    return Facts(imports, symbols[:MAX_SYMBOLS_PER_FILE])


def _js_ts(root):
    imports, symbols = [], []

    def add_decl(node):
        kind = JS_DECL_KIND.get(node.type)
        if kind:
            name = _text(node.child_by_field_name("name"))
            symbols.append(Symbol(name, kind, node.start_point[0] + 1))
            if kind == "class":
                body = node.child_by_field_name("body")
                for m in (body.children if body is not None else []):
                    if m.type == "method_definition":
                        symbols.append(Symbol(_text(m.child_by_field_name("name")), "method", m.start_point[0] + 1, name))
        elif node.type in ("lexical_declaration", "variable_declaration"):
            for d in node.children:
                if d.type == "variable_declarator":
                    val = d.child_by_field_name("value")
                    if val is not None and val.type in JS_FUNC_VALUES:
                        symbols.append(Symbol(_text(d.child_by_field_name("name")), "function", d.start_point[0] + 1))

    for ch in root.children:
        if ch.type in ("import_statement", "export_statement"):
            src = ch.child_by_field_name("source")
            if src is not None:
                imports.append(ImportRef(_text(src).strip("'\"`"), 0, (), ch.start_point[0] + 1))
            decl = ch.child_by_field_name("declaration") if ch.type == "export_statement" else None
            if decl is not None:
                add_decl(decl)
        else:
            add_decl(ch)
    return Facts(imports, symbols[:MAX_SYMBOLS_PER_FILE])


def _go_ts(root):
    imports, symbols = [], []
    for ch in root.children:
        if ch.type == "import_declaration":
            stack = [ch]
            while stack:
                node = stack.pop()
                if node.type == "import_spec":
                    path = _text(node.child_by_field_name("path")).strip('"`')
                    imports.append(ImportRef(path, 0, (), node.start_point[0] + 1))
                else:
                    stack.extend(node.children)
        elif ch.type == "function_declaration":
            symbols.append(Symbol(_text(ch.child_by_field_name("name")), "function", ch.start_point[0] + 1))
        elif ch.type == "method_declaration":
            receiver = re.findall(r"[A-Za-z_]\w*", _text(ch.child_by_field_name("receiver")).split("[")[0])
            symbols.append(Symbol(_text(ch.child_by_field_name("name")), "method", ch.start_point[0] + 1,
                                  receiver[-1] if receiver else ""))
        elif ch.type == "type_declaration":
            for spec in ch.children:
                if spec.type in ("type_spec", "type_alias"):
                    symbols.append(Symbol(_text(spec.child_by_field_name("name")), "type", spec.start_point[0] + 1))
    imports.sort(key=lambda i: i.line)
    return Facts(imports, symbols[:MAX_SYMBOLS_PER_FILE])


_GO_FIRST_DECL = re.compile(rb"^(?:func|type|var|const)\b", re.M)


def _go_fast(backend, data):
    """Go requires imports before any declaration, so only the top of the file needs the exact parser.
    Top-level names are read by pattern (gofmt puts them at the start of a line). None: parse the whole file."""
    cut = _GO_FIRST_DECL.search(data)
    if not cut:
        return None
    head = backend.extract("go", data[: cut.start()])
    if head.syntax_error:                      # e.g. the cut fell inside a comment
        return None
    text = data.decode("utf-8", "replace")
    symbols, line, at = [], 1, 0
    for m in sorted((m for kind, rx in _GO_SYMBOLS for m in rx.finditer(text)), key=lambda m: m.start()):
        line, at = line + text.count("\n", at, m.start()), m.start()
        kind = "type" if m.group(0).startswith("type") else "method" if "(" in m.group(0) else "function"
        symbols.append(Symbol(m.group(1), kind, line))
    return Facts(head.imports, symbols[:MAX_SYMBOLS_PER_FILE], False, text.count("\n") + 1)


_JS_TOP = [(kind, re.compile(rx.pattern.replace("^[ \\t]*", "^"), re.M)) for kind, rx in _JS_SYMBOLS]
_JS_NOISE = re.compile(r"""//[^\n]*|/\*.*?(?:\*/|\Z)|'(?:\\.|[^'\\\n])*'|"(?:\\.|[^"\\\n])*"|`(?:\\.|[^`\\])*(?:`|\Z)""", re.S)


def _js_fast(data):
    """Imports by pattern, accepted only when none of them starts inside a comment or a multi-line string.
    None: something is doubtful, so the exact parser must read the file."""
    text = data.decode("utf-8", "replace")
    found = list(_JS_IMPORT.finditer(text))
    if found:
        last = found[-1].start()
        inside = []
        for m in _JS_NOISE.finditer(text):
            if m.start() > last:
                break
            if "\n" in m.group(0):
                inside.append(m.span())
        if any(a < f.start() < b for f in found for a, b in inside):
            return None
    imports, line, at = [], 1, 0
    for m in found:
        line, at = line + text.count("\n", at, m.start()), m.start()
        imports.append(ImportRef(m.group(2), 0, (), line))
    symbols = [Symbol(m.group(1), kind, text.count("\n", 0, m.start()) + 1) for kind, rx in _JS_TOP for m in rx.finditer(text)]
    symbols.sort(key=lambda s: s.line)
    return Facts(imports, symbols[:MAX_SYMBOLS_PER_FILE], False, text.count("\n") + 1)


# ---------------------------------------------------------------- selector
class Extractor:
    """Uses tree-sitter where it works and the fallback everywhere else."""

    def __init__(self, allow_tree_sitter=True):
        self.ts, self.ts_error, self.ts_file_errors = None, None, 0
        if allow_tree_sitter:
            try:
                self.ts = TreeSitterBackend()
            except Exception as e:
                self.ts_error = f"{type(e).__name__}: {str(e)[:160]}"

    def backend_for(self, lang):
        return "tree-sitter" if self.ts and self.ts.supports(lang) else "fallback"

    def extract(self, lang, data, quick=False):
        if quick and lang in ("javascript", "typescript", "tsx"):
            fast = _js_fast(data)
            if fast:
                return fast
        if self.ts and self.ts.supports(lang):
            try:
                if lang == "go":
                    fast = _go_fast(self.ts, data)
                    if fast:
                        return fast
                return self.ts.extract(lang, data)
            except Exception:
                self.ts_file_errors += 1
        return fallback_extract(lang, data)

    def info(self):
        langs = TreeSitterBackend.LANGS
        return {
            "parsers": {lang: self.backend_for(lang) for lang in langs},
            "tree_sitter_versions": self.ts.versions() if self.ts else None,
            "tree_sitter_error": self.ts_error,
            "grammar_errors": self.ts.errors if self.ts else None,
        }
