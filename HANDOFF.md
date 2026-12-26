# RepoAI v2 backend: HANDOFF
Updated 21 Dec 2026 (M-A finished in code). Contains no secrets. Frontend: separate React/Vite app (FRONTEND_GUIDE.md). Demo 31 Dec, freeze 28 Dec.

## Rules
Zero budget. Keys never in chat or git. Say "working" only when tested. Windows PowerShell steps with expected results. Plan first, no code before approval. Never say "guaranteed correct": "verified" = named files/functions/imports exist.

## Architecture
- Backend: FastAPI on Vercel Hobby (project `repoai-v2`, repo github.com/dipesh26/repoai-v2). Python 3.12, tree-sitter pinned (0.26.1 / python 0.25.0 / javascript 0.25.0 / typescript 0.23.2).
- Frontend: React/Vite SPA, separate Vercel project (recommended repo `repoai-v2-web`; v1 repo `RepoAI` stays untouched and live). Browser calls the backend with CORS (allowlist in `ALLOWED_ORIGINS`).
- Supabase (auth + `workspace_sessions`) stays as is. Browser syncs directly (RLS). Backend never reads or writes it. Tombstone rows `{id, deletedAt}` are frontend only.
- Streaming: `fetch` + newline-separated JSON (NDJSON). No SSE/WebSocket.
- Pipeline: resolve commit -> file list (git tree = authority for "file exists") -> archive zip -> read code (tree-sitter, `ast` fallback) -> link imports (relative, Python packages, tsconfig paths, workspace packages) -> graph/summary -> optional AI (descriptions + overview, names checked) .
- AI: models discovered from the keys, sorted by rules in `repoai/ai/catalog.py`; router with fallbacks (Gemini Lite first, Groq fallback); provenance recorded. Gemini key and Groq key live only in Vercel env vars.

## Decisions (stable numbers; do not reopen without a real problem)
1 audience you + public. 2 public, free tier. 3 our keys server-side only. 4 baseline comparison is a separate evaluation. 5 no hard size limit, Airflow is the 10k-file test. 6 three saved repos under "Try:" (react, shadcn-ui/ui, tailwindcss). 7 sources: GitHub + local folder. 8 partial analysis with visible note. 9 uploads parsed in browser. 10/12 superseded: accounts and chat history stay in Supabase (frontend). 11 privacy text names AI providers. 13 saved repos show saved date/commit, no fake wait. 14/16 limits from dashboards in config. 15 public results cached by repo+commit (M-C). 17 18+, not EEA/UK/CH, consent checkbox. 19 no Hugging Face. 21 Vercel Hobby main, Render fallback. 22 pin commit SHA; git list decides existence. 24 models: gemini-3.5-flash-lite default, 3.1-flash-lite second pool, gemini-3.8-flash blocked, Groq gpt-oss-120b/20b, qwen3.8-27b. 25 chains in config. 26 Upstash free for counters/cache. 27 discovery with rules; unrecognized models reported not used. 28 router rules (minute wait, daily mark until reset, 503 retry once). 29 provenance + pinned eval mode. 30 own-key section stays as OPTIONAL backup (frontend sends `ai:false`); server AI is default. 31 reserve whole models for testing. 32 Gemma only after bake-off. 33 no more probes. 36 pinned parser versions. 37 languages read: Python, JS, TS/TSX. 40 sentences naming nonexistent things are removed; wording is AI-written, labelled. 41 structure first, AI after. 42 public overview chain starts with the two 500/day Lite models. 43 GEMINI key now, GROQ at chat, Upstash at M-C.
44 frontend kept; backend adapts. 45 backend is the only GitHub client for GitHub repos. 46 NDJSON streaming. 47 token check via Supabase Auth server (JWKS is ES256, so local verify is possible later). 48 two Vercel projects + CORS. 49 do not deploy the new frontend publicly before limits exist (M-C). 50 empty repo = HTTP 409 or zero files in the file list, never GitHub `size`. 51 JS/TS imports resolve through tsconfig `paths`/`baseUrl` and workspace package names. 52 cut order below. 53 (pending) local-folder sessions should not sync artifacts/messages to Supabase.

## Env vars (names only)
Backend (Vercel `repoai-v2`): GEMINI_API_KEY, GROQ_API_KEY (M-D), GITHUB_TOKEN (read-only public), DEV_ACCESS_KEY (dev only, removed at launch), ALLOWED_ORIGINS (comma list of frontend origins; default localhost:8080), UPSTASH_REDIS_REST_URL, UPSTASH_REDIS_REST_TOKEN (M-C), SUPABASE_URL, SUPABASE_ANON_KEY (public values, M-C).
Frontend (Vite): VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY, VITE_API_BASE_URL (backend origin), VITE_DEV_ACCESS_KEY (local .env only, never committed).
Local machine: GEMINI_API_KEY, GROQ_API_KEY as Windows user variables (set with a hidden prompt).

## Endpoint contract
Common: base = backend origin. Headers: `Content-Type: application/json`; `Authorization: Bearer <supabase token>` optional (checked from M-C); `x-access-key` while DEV_ACCESS_KEY is set. Errors: HTTP 400 `{error:"bad_url"|"bad_request", message}`, 401 `{error:"bad_key"}`, 429 `{error:"busy"|"limit", retryAfterS}` (M-C). Mid-stream failure: event `{event:"error", code, message}`; codes: not_found, rate_limited, empty_repo, network, time_budget, bad_archive, internal.

### M-A  POST /api/repos/analyze   (done)
Body `{ url: string, ref?: string, ai?: boolean }` (url forms: https://github.com/o/r, github.com/o/r, o/r, .git, /tree/<ref>). `ai:false` skips server AI (use when the user's own key mode is active).
NDJSON events, each with `t` (seconds since start):
- `{event:"stage", stage, t, commit?}` stage in resolving_commit, fetching_tree, downloading_archive, parsing_imports, building_graph, describing_files, writing_overview
- `{event:"progress", stage, done, total, t, detail?, truncated?}` (fetching_tree: file count; downloading_archive: size; parsing_imports: files read; describing_files: files described)
- `{event:"repo", repo: AnalyzedRepo, t}`
- `{event:"insights", insights: RepoSummaryInsights+extras, t}` (M-B, when ai true)
- `{event:"insights_error", message, t}`
- `{event:"done", partial, timings, t}` or `{event:"error", code, message, t}`
AnalyzedRepo fields owned by the server (existing types unchanged): id, name, fullName, owner, source:"github", url, description, stars, forks, language, mainLanguage, license, defaultBranch, commitSha, commitShortSha, hasReadme, totalFiles, languages, languageBreakdown, topFolders, extraFolderCount, startHere, mainPackages, files (max 500, shallow/key first), graphData (max 60 nodes, 400 links, node.type in react|ts|config, group = folder index, val 4-20), techDebtItems, techDebtChecks, analyzedAt, artifacts.readme, artifacts.techdebt.
Filled by the BROWSER from `rawFiles`: dependencies, packageJson, setupInfo, artifacts.setup, artifacts.summarize. Server sends `dependencies: []` and empty strings for those.
New optional fields: `rawFiles: Record<path,string>` (README, manifests, tsconfig, up to 10 key source files, max 600 KB), `analysis: {schema, partial, notes[], unsupportedLanguages{}, filesRead, filesTotal, parsers{}, timings{}}`.
Tech debt in M-A (whole repository): circular imports, broken relative imports, missing lockfile, oversized files, missing tests, tsconfig strict false. Content checks (secrets, TODO, console.log, unused deps) are M-E.

### M-B  insights (same stream, ai:true)  (code done, needs live test)
`insights = { claims:[{text, evidence(real file path)}], folderDescriptions:{folder:text}, modelLabel, purpose?, components?[{name,description,paths[]}], startHere?[{path,reason}], fileDescriptions?{path:{summary,role,keyNames[],model}}, checked?{namesVerified,namesRejected,sentencesRemoved,pathsVerified,pathsRejected,componentsRemoved}, provenance?, errors? }`. Names are checked against the code; wording is AI-written.

### M-C  limits, cache, token (next)
First event may be `{event:"cached", savedAt}`. HTTP 429 `{error:"busy"|"limit", retryAfterS}`. `GET /api/samples` -> `[{fullName, commitShortSha, savedAt}]`. Supabase token verified by calling `{SUPABASE_URL}/auth/v1/user` (cached ~60 s). Upstash cache by repo+commit. One uncached analysis per server at a time.

### M-D  POST /api/chat (after M-C)
Body `{ sessionId, repoId(fullName), commitSha, message, fileContext?: string (one path), history:[{role,content}] }` (last 8 turns, each <= 4000 chars). Stream events use `type`: `thinking`(content), `token`(content), `citation`(path,startLine,endLine; server-verified), `check`(unverifiedNames[]), `done`(model,tokens), `error`(code,message). `not_indexed` error -> frontend re-runs analyze then retries. ChatMessage additions (optional): citations?, model?, unverifiedNames?.

### M-E  tech debt content checks (secrets, TODO/FIXME, console.log, unused deps) + security/legal text.

## Status
Done and tested against a FAKE GitHub (149 tests pass, 19 more need FastAPI or tree-sitter and run on the laptop): M1 backend core, M2 AI layer (not wired to chat), M-A endpoint POST /api/repos/analyze, CORS, tsconfig and workspace-package resolution, real stage events, empty-repo handling (409, 404 on tree, or zero files; never GitHub `size`), whole-repo tech debt checks (circular, broken relative imports, lockfile, oversized, tests, strict). Live-tested earlier: Airflow 21-24 s end to end on the older endpoint. NOT live-tested: POST /api/repos/analyze, tsconfig aliases on real repos (react, shadcn-ui/ui, tailwindcss), CORS from a browser, the frontend connection.
Files: `docs/ANTIGRAVITY_M-A.md` (frontend task), `contract/analyze_sample.ndjson` (recorded stream from the fake repo), `contract/language_cases.json` (language and node type cases), `tools/summarize_stream.py` (prints a summary of a saved stream).
Next: connect frontend (docs/ANTIGRAVITY_M-A.md), M-C (Upstash, limits, token), M-D chat, M-E.
Cut order if short: M-C extras and M-E first; then chat extras; keep chat citations before the checked overview.

## Deploy / run
Backend: push to github.com/dipesh26/repoai-v2 main; Vercel project `repoai-v2` redeploys (root `./`, preset FastAPI). Env changes need a Redeploy. Local: `py -3.12 -m venv .venv`, `.\.venv\Scripts\python.exe -m pip install -r requirements-dev.txt`, tests `.\.venv\Scripts\python.exe -m unittest discover -s tests -t .`, run `.\.venv\Scripts\python.exe -m uvicorn index:app --port 8000`.
Frontend: new repo, new Vercel project (Vite), env VITE_*, add its URL to Supabase redirect URLs, to backend ALLOWED_ORIGINS, and to vercel.json CSP connect-src.
