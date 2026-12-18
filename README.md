# RepoAI v2

Paste a public GitHub link and get a checked picture of the repository: file list, dependency map, key files.
Version 1 lives in a separate repository and is not touched by this one.

## Secrets
Keys and tokens live only in environment variables (your Windows user variables, and the Vercel project settings).
Never type a key into a file, a command line or a chat. `.gitignore` blocks `.env` files, but it only protects files
that were never committed.

## Environment variables
| Name | Where | Purpose |
| --- | --- | --- |
| `DEV_ACCESS_KEY` | Vercel | While the site is in development, the page asks for this key. Remove it before the public launch. |
| `GITHUB_TOKEN` | Vercel (later) | Raises the GitHub rate limit. Read-only access to public data is enough. |

## Local setup (Windows, PowerShell)
```powershell
py -3.12 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements-dev.txt
.\.venv\Scripts\python.exe -m unittest discover -s tests -t . -v
.\.venv\Scripts\python.exe -m uvicorn index:app --port 8000
```
Then open http://127.0.0.1:8000 in a browser.

## Layout
- `index.py` web app and API (FastAPI). Vercel finds `app` here.
- `repoai/` the analysis: `github.py` (commit, git file list, archive), `extract.py` (tree-sitter with a fallback parser),
  `resolve.py` (imports to files), `graph.py` (key files), `verify.py` (claim checker), `pipeline.py` (the steps).
- `static/` the first page. `tests/` unit tests. `docs/` decisions and results.

## What "verified" means here
The checker confirms that a named file, function, class, method or import exists in the code. It does not confirm that a
description of what the code does is correct.

## Checking AI models (needs your keys in the environment variables GEMINI_API_KEY and GROQ_API_KEY)
```powershell
.\.venv\Scripts\python.exe -m repoai.ai.cli discover
.\.venv\Scripts\python.exe -m repoai.ai.cli probe gemini:gemini-3.5-flash-lite groq:openai/gpt-oss-20b
```
`discover` lists the models your keys can see and sorts them with the rules in `repoai/ai/catalog.py` (no quota used).
`probe` makes one tiny call per model you name.
