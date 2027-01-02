"""Constants and limits. Values here are design choices, not measurements."""

VERSION = "0.1.0"
SCHEMA = 1

MAX_FILE_BYTES = 256 * 1024      # larger code files are listed but not read
TIME_BUDGET_S = 150.0            # download plus read budget; after it, analysis is partial (leaves room for AI under 300 s)
PROGRESS_EVERY_S = 1.5           # minimum seconds between progress events
CACHE_VERSION = "12"              # raise this whenever a change alters analysis results
CACHE_TTL_S = 7 * 24 * 3600
LOCK_TTL_S = 120
INDEX_MAX_CHARS = 3_000_000      # largest saved search index
BUSY_RETRY_S = 20
LIMIT_PER_HOUR = 20              # uncached analyses per signed-in user, or per IP for guests
USER_CHECK_TTL_S = 60
CHAT_PER_HOUR = 40
CHAT_TYPE_DELAY_S = 0.02        # pause between small pieces of a checked paragraph, so it appears gradually
CHAT_FILES = 10                  # most files read for one question
CHAT_LOCAL_FILES = 5             # most files a browser may send with one question
CHAT_CONTEXT_CHARS = 36000       # for models with a large per-minute limit (Gemini)
CHAT_SMALL_CHARS = 10000         # second try for models limited to 8K tokens a minute (Groq)
LOCAL_SUMMARY_FILES = 12         # files a browser may send to summarise a local folder
LOCAL_SUMMARY_PER_HOUR = 20
LOCAL_FILE_CHARS = 100_000       # most text accepted for one file sent from a local folder
CHAT_CITE_LINES = 60             # a citation may not span more lines than this

BIG_REPO_FILES = 1500            # above this many code files, third-party copies and test data are not read
NOT_OUR_CODE = {"vendor", "third_party", "node_modules"}
TEST_DATA = {"fixtures", "__fixtures__", "testdata"}

KEY_FILES = 30                   # how many key files the ranking returns
MAX_SYMBOLS_PER_FILE = 200
MIN_FILES_FOR_AI = 3             # with less code than this, an AI overview has too little to stand on

LANG_BY_EXT = {
    ".py": "python",
    ".js": "javascript", ".jsx": "javascript", ".mjs": "javascript", ".cjs": "javascript",
    ".ts": "typescript", ".mts": "typescript", ".cts": "typescript",
    ".tsx": "tsx",
    ".go": "go",
}

BINARY_EXT = {
    ".png", ".jpg", ".jpeg", ".gif", ".ico", ".svg", ".pdf", ".zip", ".gz", ".tar", ".jar",
    ".class", ".exe", ".dll", ".so", ".dylib", ".bin", ".woff", ".woff2", ".ttf", ".eot",
    ".mp3", ".mp4", ".mov", ".webm", ".whl", ".pyc", ".lock",
}

MANIFESTS = {
    "readme.md", "readme.rst", "readme.txt", "readme", "package.json", "pyproject.toml",
    "setup.py", "setup.cfg", "requirements.txt", "dockerfile", "go.mod", "pom.xml",
    "cargo.toml", "makefile", "docker-compose.yml", "docker-compose.yaml", "tsconfig.json",
}

ENTRY_NAMES = {
    "main.go", "main.py", "app.py", "__main__.py", "manage.py", "wsgi.py", "asgi.py", "cli.py",
    "index.js", "index.ts", "index.tsx", "main.js", "main.ts", "server.js", "server.ts",
    "app.js", "app.ts", "app.tsx", "app.jsx", "main.tsx", "main.jsx", "index.jsx", "index.mjs", "main.mjs", "server.mjs",
}

LOW_PRIORITY_DIRS = {"tests", "test", "__tests__", "spec", "docs", "doc", "examples", "example",
                     "benchmarks", "benchmark", "fixtures", "vendor", "third_party"}

# status codes for each file in the result
ST_NOT_CODE, ST_PARSED, ST_TOO_LARGE, ST_NOT_IN_ARCHIVE, ST_PARSE_ERROR, ST_BUDGET, ST_LINK, ST_SKIPPED = 0, 1, 2, 3, 4, 5, 6, 7

# Common code extensions in languages RepoAI does not read yet. Used only to tell the user what was left out.
OTHER_LANGS = {
    ".java": "Java", ".kt": "Kotlin", ".rs": "Rust", ".c": "C", ".h": "C and C++ headers",
    ".cc": "C++", ".cpp": "C++", ".cs": "C#", ".rb": "Ruby", ".php": "PHP", ".swift": "Swift",
    ".scala": "Scala", ".m": "Objective-C", ".sh": "Shell", ".bash": "Shell", ".sql": "SQL", ".dart": "Dart",
    ".lua": "Lua", ".r": "R", ".ex": "Elixir", ".exs": "Elixir", ".erl": "Erlang", ".hs": "Haskell",
    ".clj": "Clojure", ".vue": "Vue", ".svelte": "Svelte", ".pl": "Perl", ".ps1": "PowerShell",
}
