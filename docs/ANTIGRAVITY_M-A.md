# Antigravity task: connect the frontend to the backend (M-A)

Do not change any existing field name or type in FRONTEND_GUIDE.md. Everything new is optional and listed here.

## Environment
- `.env` (local, never committed): `VITE_API_BASE_URL=https://repoai-v2.vercel.app` (or `http://127.0.0.1:8000` for a local backend), `VITE_DEV_ACCESS_KEY=<dev key>` while the backend has DEV_ACCESS_KEY set.
- `vercel.json` CSP `connect-src`: add the backend origin.

## Call
`POST {VITE_API_BASE_URL}/api/repos/analyze` with headers `Content-Type: application/json`, `x-access-key: <VITE_DEV_ACCESS_KEY>` (dev only), `Authorization: Bearer <Supabase access token>` when signed in.
Body: `{ "url": "<what the user typed>", "ai": <true unless own-key mode is active> }`. Optional `ref`.
Use `fetch` with `signal` (existing AbortController) and read `response.body.getReader()`; split on `\n`; `JSON.parse` each line. See `contract/analyze_sample.ndjson` for a real recorded stream.
Non-200 before the stream: JSON `{ error, message }` (400 bad_url, 401 bad_key; later 429 busy or limit with `retryAfterS`).

## Events (each has `t`, seconds since start)
- `{event:"stage", stage}`: `resolving_commit`, `fetching_tree`, `downloading_archive`, `parsing_imports`, `building_graph`, then (ai true) `describing_files`, `writing_overview`. Map to `ProgressEvent` in `backendProgressMapper.ts` (stage name = event stage; show `label` text of your choice).
- `{event:"progress", stage, done, total, detail?}`: `fetching_tree` (detail "16,178 files"), `downloading_archive` (detail "91.6 MB"), `parsing_imports` (done/total files), `describing_files`.
- `{event:"repo", repo}`: a complete `AnalyzedRepo`. Open the workspace as soon as this arrives.
- `{event:"insights", insights}`: `RepoSummaryInsights` (claims, folderDescriptions, modelLabel) plus optional extras. Store as `repo.insights` (new optional field). Summary tab: use it instead of calling `generateRepoSummaryInsights`.
- `{event:"insights_error", message}`: show the built-in summary, labeled as basic.
- `{event:"done", partial, timings}` / `{event:"error", code, message}`. Codes: not_found, rate_limited, empty_repo (message "This repository has no files."), network, time_budget, bad_archive, internal.

## Fields in `repo` that replace browser computations (for GitHub repos only)
`id, name, fullName, owner, source, url, description, stars, forks, language, mainLanguage, license, defaultBranch, commitSha, commitShortSha, hasReadme, totalFiles, languages, languageBreakdown, topFolders, extraFolderCount, startHere, mainPackages, files, graphData, techDebtItems, techDebtChecks, analyzedAt`, `artifacts.readme`, `artifacts.techdebt`.
- `files`: at most 500, shallow and key files first. `totalFiles` is the true count. Show "showing N of totalFiles".
- `graphData`: at most 60 nodes, real import links among them. `type` is `react`, `ts` or `config` (same rules as `getNodeType`). Colors stay computed in the frontend.
- `mainPackages[].manifest` is the manifest path that declares the package, or "" when none does.

## Fields the browser still computes, from the new `repo.rawFiles` (`Record<path, string>`: README, manifests, tsconfig, up to 10 key source files)
`dependencies`, `packageJson`, `setupInfo`, `artifacts.setup`, `artifacts.summarize`. The server sends `dependencies: []` and empty strings for those. Run your existing functions on `rawFiles` exactly as they ran on `fileContents`.

## New optional field `repo.analysis`
`{ schema, partial, notes: string[], unsupportedLanguages: Record<string,number>, filesRead, filesTotal, parsers, timings }`. Show `notes` in the Summary tab (for example "Go files were not read"). Do not store `rawFiles` in synced sessions (strip it in `trimSessionForStorage`; keep `analysis`).

## Stop doing (GitHub repos only)
No `api.github.com` calls, no timer-based stages, no Code Map or Tech Debt computed from 10 files. Keep `analyzeLocalFiles` for uploaded folders unchanged. Keep own-key mode: when active, send `ai:false` and use the browser AI path as today.

## Quick check against the contract
Run your `inferDisplayLanguage` and `getNodeType` on `contract/language_cases.json` (path, displayLanguage, nodeType). Report any mismatch.
