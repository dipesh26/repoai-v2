# RepoAI v2 backend: HANDOFF
Updated 21 Dec 2026 (M-A finished in code). Contains no secrets. Frontend: separate React/Vite app (FRONTEND_GUIDE.md). Demo 31 Dec, freeze 28 Dec.

## Update 26 Dec (newer than anything below; where they differ, this wins)

Roles: backend is built in the main build chat only; Antigravity builds the frontend (`frontend/`); the advisor chat reviews.
Repo: one repo, repoai-v2 (backend at top level, `frontend/`). Old `RepoAI` repo stays untouched. Report work as "Tested" or "Not run".

State at facaf26: deployed, auto deploy works. 149 tests passed on the laptop (at 9fd86e2). Frontend builds.
Live analyze, AI off, ONE run each: pallets/click 179 files 2.3 s; vuejs/core 710 files 2.8 s; facebook/react 7,353 files 19.7 s server time. React with AI 28.5 s (gemini-3.5-flash-lite).

Decisions:
- Verified rule: every claim shown (server AI, chat, own-key AI) is checked against the code at the pinned commit. Unchecked claims are not shown.
- Languages (replaces 37): all. Go, then C and C++, then the rest best effort; an edge only if the target is in the git list; coverage in analysis.notes.
- Samples (replaces 6): Linux, TensorFlow, Kubernetes. Offline script on the laptop saves real results (commit, savedAt, real stage timings). Live first; on failure or timeout send the saved one in a `cached` event, marked as saved. `fresh:true` (`?fresh=1`) forces live. Same result for every visitor. No fake timer.
- AI (replaces 42): small model describes files, larger model writes the overview, automatic fallback to small when its daily quota ends. Model and tier per claim. Big repos: top-ranked files only, noted.
- Token check: ask Supabase (keeps 47), with a cache in front.
- Own key: `ai:false`, browser calls the provider. Add a verify endpoint (no AI, no key): claims + repo + commit -> pass/fail per claim. CORS headers x-user-ai-provider / -key / -model behind a flag, default off. Keys never logged, stored or echoed; strip hidden characters.
- Big repos: up to about 250 s (Hobby max 300 s), structure first, honest partial notes, AI never blocks structure, one uncached run at a time, measure CPU per repo (4 h/month). Syntax-error files counted as partly read.
- Empty repo: git file list, never `size` (keeps 50).
- Timings quoted to faculty or in the paper: median of 3 runs.
- Chat: contract below; `not_indexed` re-runs analyze; citations verified before display.
- CORS: localhost:8080 only until the frontend is deployed, then add its exact origin by env var. No public frontend before limits and cache.
- Frontend: strip rawFiles and bulky fields before Supabase sync.
- Launch task: record what goes to which AI provider, what is logged, what is cached.

Step 2 (26 Dec): code written in `repoai/gate.py`; 161 tests pass with fakes (GitHub, Supabase, Upstash). NOT run on Vercel or against real Upstash/Supabase.
`/api/repos/analyze` body also takes `fresh` (frontend `?fresh=1` still to do). Cache key repo+commit, 7 days; raise CACHE_VERSION in config when results change. Only complete results are saved. One uncached run (429 busy), 20 uncached runs/hour per user or guest IP (429 limit). A bad or expired token counts as a guest. Old GET analyze endpoints are closed on Vercel once DEV_ACCESS_KEY is removed.

Step 3a (26 Dec): Go is read and linked (go.mod modules and local replace; one main file per package). Fewer than 3 readable files: no AI overview. The AI `purpose` is no longer a claim; a component made only of documents is dropped; "no tests" only when there is code. CACHE_VERSION 2. 167 tests pass. Kubernetes in the build sandbox (not Vercel, one run): 32,133 files, 18,356 read, 21 s. Still to do: 3b longer time budgets, 3c saved results.

Kubernetes live on Vercel (27 Dec, one run, AI off): 44.2 s end to end, 18,356 of 32,133 files read, not partial. Time budget raised from 40 s to 150 s (not yet run live).

Chat (27 Dec): POST /api/chat written in `repoai/chat.py`; 176 tests pass with fakes. NOT run against real models or Vercel. Picks files by path (not content search), router stage `chat` (Groq first, Gemini small fallback), 40 questions/hour. A sentence shows only with a valid citation and code names found in the cited lines; `check.removedSentences` counts the rest. Own-key chat is off; own-key verify endpoint not built. Own-key summary still only checks that the evidence file exists. Frontend still to connect.

Local folder chat (27 Dec): POST /api/chat/local `{message, files:[{path,content}] (1-5, 100k chars each), fileContext?, history?, sessionId?}`, same events as /api/chat. Contents are not cached, stored or logged; .env and key-like files are dropped. Browser must ask consent, choose files (searching contents) and skip secrets. NOT run live; frontend to connect.

Summary (27 Dec): user chose "balanced": `insights.summary = [{title, bullets, items[]}]` (6 sections, router stage `report`, larger model first). Sentences naming things that do not exist are removed; wording is not proven. No "AI-written" note, file list or model name on the card (user choice). `claims` carries the same text for older UI. CACHE_VERSION 3. NOT run with a real model. Local folders have no such summary yet.

README draft + local summary (27 Dec, user request): GitHub repos with no README get `insights.generatedReadme` (built from the checked summary). POST /api/summary/local `{name, paths[], files[{path,content}] (1-12)}` -> `{summary, readme}` or 400/429/503; nothing stored. CACHE_VERSION 5. NOT run with a real model; frontend to connect (consent first).

Speed (27 Dec): Go parses only the file head (imports) + pattern symbols. Above 1500 code files: vendor/third_party/test-data folders are listed, not read; JS/TS imports read by guarded pattern, exact parser when doubtful. Sandbox, parsing CPU only: Kubernetes 18.2 -> 2.8 s (imports identical), React 11.0 -> 0.9 s (7 files differ: Flow files the exact parser failed on). CACHE_VERSION 6. NOT yet timed on Vercel. Frontend: user wants the workspace to open only when summary and all tabs are ready.

Chat v2 (27 Dec, user said Go). Approved steps: 1 natural answers, 2 balanced check (a block with a nonexistent name is removed whole), 3 keyword search over function/class names and contents plus imported files, 4 chips use real data (summary, Code Map, Tech Debt, dependencies), 5 embeddings if free limits allow (need AI Studio and Groq limit pages). Steps 1-2 written, not run with a real model. The older per-sentence citation rule for chat is replaced.

Chat v3 (28 Dec): no fixed answer shape; follow-ups don't repeat; made-up examples allowed and labelled; line references stripped from text; a name is highlighted once; real streaming from Groq and Gemini, each paragraph checked then sent a few words at a time. NOT run with a real model.

Summary speed (28 Dec): for the app, the old overview call is gone; 6 file notes run in parallel (8 s cap) and feed the single `report` call. Folder descriptions come from the summary. NOT timed with real models.

Chat step 3 (29 Dec): `repoai/search.py`. The analysis saves a name-and-import index (Upstash, `idx:` key); chat ranks files by path and defined names, follows imports, reads up to 10 files / 36k chars, 10k on the Groq retry. Chat chain: Gemini Lite models first, then Groq. Full file contents are not indexed. CACHE_VERSION 7. NOT run with real models.

Chat step 4 (29 Dec): `repoai/facts.py` gives the four chips (and short typed forms) data from the saved analysis; GitHub only, no frontend change. No greetings, examples only on request, fallback sources. NOT run with a real model. Local-folder chips still send only files.

Chip fix (29 Dec): tech debt and dependency chips are written from saved data with no model (the model had reported passed checks as findings). Architecture and improvements stay model-written.

Own key (29 Dec, user approved: replaces the browser-only plan): headers x-user-ai-provider (gemini|groq|openai), x-user-ai-key, x-user-ai-model on analyze, chat, chat/local, summary/local. All AI for that request uses it, never ours; 400 / event code bad_user_key on failure. Not stored or logged; AI output from a user's key is not cached. Frontend must send the headers and ai:true. ALLOW_USER_KEYS=0 turns it off. NOT run with real keys.

Generated README (30 Dec, user approved): `repoai/readme.py`. GitHub: `insights.generatedReadme` when there is no README or it has under 150 words, so it can exist while hasReadme is true. Local: /api/summary/local also returns `readmeIsShort`. CACHE_VERSION 9. Frontend: switch between Repository and Generated README.

Generated README v2 (30 Dec): keeps the original's header (logo, badges, text) and its own sections, adds generated sections between, no inline code. User decided: no switch; show the generated one whenever it exists. CACHE_VERSION 10.

Content checks (30 Dec): `repoai/contentscan.py` adds secrets (never the value), TODO/FIXME, console.log/debugger, committed .env files and unused npm dependencies (complete runs only). Code files only. CACHE_VERSION 11. Not run on Vercel.

Second-model check (31 Dec, user said Go): `repoai/ai/factcheck.py`, router stage `check`. Summary checked once and cached; chat checked in at most two calls (first paragraph, then the rest). If the checker is unavailable or unreadable the answer is shown unchanged with no notice (user choice). CACHE_VERSION 12. NOT run with real models; effect not measured.

Order: 1 connect frontend, 2 limits/cache/Supabase check, 3 Go + longer budgets + saved results, 4 chat (+ AI split, verify endpoint), 5 C/C++ then Linux and TensorFlow, 6 other languages. Demo 31 Dec, freeze 28 Dec.

Not done: browser test of the new frontend and CORS, Go/C/C++, longer budgets, saved results, cache, limits, chat, AI split, verify endpoint. The AI `purpose` text is not verified. 936 React files had syntax errors.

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
