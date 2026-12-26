# RepoAI v2: decisions, results and where things are
Last updated: 15 December 2026. Contains no secrets.

## Project
RepoAI: paste a public GitHub link, get a verified overview, dependency map, file viewer and chat. M.Tech final year project, public on a free tier, paper later. Zero budget. Windows laptop. Submission and demo date: **31 December 2026**.
"Verified" means named files, functions and imports exist. Never say "guaranteed correct". Unchecked claims are not shown.

## Decisions (numbers are stable, do not reopen without a real problem)
1. Audience: you plus public visitors. Reference user: open-source contributor.
2. Public, on a free-tier host.
3. Our own Gemini and Groq keys, server-side only, never in the browser or in chat.
4. Baseline comparison is a separate evaluation (time, tokens, correct claims), not on the product screen.
5. No hard size limit by design. The real limit is measured. Airflow (13,846 files) is the 10,000-file test repo.
6. Three saved repos under "Try:". Click fills the box and starts the analysis. Any analysis of those repos returns the saved result.
7. Sources: public github.com links, plus folder upload (no zip).
8. Too-big repos get a partial analysis with a visible note. Only checked claims are shown.
9. Upload: browser filters (node_modules, .git, binaries, large files, secret files), "Reading folder" step with a count. Server reads and parses only, never runs code, stores nothing.
10. Upload results live only in the browser session. Never in the shared cache. Not in paper speed numbers unless tested separately.
11. Upload screen and Privacy page say code is sent to the AI providers.
12. Chat is stateless: the browser picks snippets. Answers cite file and lines. Session-only history.
13. Saved repos show saved date, commit and a "saved result" note. No fake waiting. Paper numbers come only from a cache-bypassing evaluation mode.
14/16. Free-tier limits come from your dashboards and live in a config file.
15. Public GitHub results are cached by repo and commit. Uploads never are.
17. Terms: 18+, not for EEA, UK or Switzerland on the free service, consent checkbox before the first upload. No geo-blocking.
18. Revised by 31: reserve whole models for testing and evaluation.
19. Hugging Face is out (Docker Spaces are paid).
21. Main host: Vercel Hobby. Fallback: Render Free.
22. Pin the commit SHA on every run. The git file list decides which files exist. The zip is only a source of content.
23. Upload goes in batches under about 4 MB each (Vercel Hobby request limit). The browser merges results.
24. Models: gemini-3.5-flash-lite is the default. gemini-3.1-flash-lite is a second 500-a-day pool. gemini-3.6-flash works but was slow. gemini-3.8-flash is out (503 errors). Groq: openai/gpt-oss-120b, openai/gpt-oss-20b, qwen/qwen3.8-27b.
26. Storage: Upstash Redis Free for counters, visitor limits and the cache. The 3 saved results ship as files in the deployment. Never add a payment method to Upstash.
27. Model discovery with rules. Unrecognized models are reported, never used. Health probes stay minimal so the 20-a-day models keep their quota.
28. Router: per-minute limit means a short wait then the next model; daily limit means mark used up until the reset; 503 means retry once then the next model. Marks live in Upstash.
29. Provenance: every result and claim records the model that produced it. Evaluation mode pins one model per stage and never falls back.
30. Visitor keys: not now. Revisit after milestone 6 if there is time.
31. Reserve by model (some models for testing and evaluation, the rest for visitors).
32. Gemma 4 as a summary fallback only after a bake-off.
33. No more throwaway probes. The real backend measures. Deploy by git push.
34. Milestone order and dates below.
35. Repository: github.com/dipesh26/repoai-v2 (public). Version 1 is untouched. Local folder: C:\Users\dipesh\Downloads\repoai-v2. Secrets only in environment variables.

36. Dependency versions are pinned to what worked on Vercel: tree-sitter 0.26.1, tree-sitter-python 0.25.0, tree-sitter-javascript 0.25.0, tree-sitter-typescript 0.23.2.
37. Language scope for version 1: Python, JavaScript, TypeScript and TSX. Other languages are listed and reported as not read. Go and Java may come later if time allows (to be confirmed).

38. AI layer lives in repoai/ai: catalog (rules and limits table), providers, discovery, router, store. Marks and counters use memory until Upstash is set up (needed for the capacity guard in milestone 6).
39. A model with no limits recorded from the dashboard is reported but not used (for example gemini-3.5-flash and gemini-3.7-flash). Only one uncached analysis runs per server at a time (milestone 6).

40. What an AI description may show: any sentence naming a file, folder, function, class or package that does not exist is removed; path lists are cut to real paths; components with no real path are dropped. The wording itself is AI-written and labeled as not checked. "Verified" means the names exist, not that the description is right.
41. The structure result is sent first (about 23 s for Airflow). The AI stage follows (key file descriptions in parallel, then the overview), so a usable result never waits for AI. Time budgets: about 20 s for descriptions, about 28 s for the overview.
42. Public overview chain starts with the two 500-a-day Lite models. The big 20-a-day models are kept for testing and evaluation (decision 31). Groq limits are learned from response headers (on 17 Dec gpt-oss-20b reported 100 requests a day, 1,000 on 14 Dec).
43. Keys on Vercel: GEMINI_API_KEY now (marked sensitive). GROQ_API_KEY when chat is built. Upstash in milestone 6.

44 to 53: see HANDOFF.md (frontend kept, backend is the only GitHub client, NDJSON streaming, Supabase stays, two Vercel projects with CORS, empty repo by file list, tsconfig and workspace resolution, cut order, local-folder sync pending).

## Milestones (my effort estimates, not promises)
1 backend core and first page (by about 22 Dec). 2 AI layer. 3 real UI. Then 6 saved repos and capacity guard, 7 deploy hardening and Privacy and Terms (by about 26 Dec). Then 4 chat and 5 folder upload if on schedule (27 to 28 Dec; decide on 24 Dec). 8 evaluation mode. 9 rehearsal on college internet and submission pack (29 to 30 Dec).

## Measured on the live site (Vercel Hobby, 16 December 2026, one run each, not paper numbers)
- apache/airflow, commit 02dd49e: 16,118 files in git, 9,737 source files read, 25,751 import links, not partial. Total 22.85 s: resolve 0.15, file list 0.49, download 8.18, read 13.37, link 0.41. About 15 CPU seconds per analysis. Result 5.7 MB, delivered by streaming. Progress arrived live.
- kubernetes/kubernetes: 32,119 files in git, but only 9 source files read, because the code is Go (not read yet). 9.8 s, mostly the 8 s download.
- tree-sitter runs on Vercel (Python 3.12.16): all four grammars load.
- Capacity: at about 15 CPU seconds per Airflow-size analysis, Hobby's 4 CPU-hours is roughly 950 such analyses a month if Vercel counts CPU the same way. Smaller repos cost less. A CPU guard is needed before the public launch.

- Two Airflow analyses at once (17 Dec): both ran on the same server instance and took about 40 s each (about 1.7 times one alone). Progress was still live. The second one finished at 39.8 s against the 40 s budget.
- Vercel Active CPU matched our own CPU measurements: 46 s used for the project after five analyses, against about 47 s measured. So the capacity numbers above can be trusted.
- All 55 tests pass on the laptop with the real tree-sitter parser (no skips).

- AI layer against the real services (17 Dec, 1 request each): gemini-3.5-flash-lite answered in 1.9 s; groq gpt-oss-20b in 1.1 s. Model list: 70 Gemini and 11 Groq models; 10 usable, 10 reported but not used, 43 excluded.

## Measured earlier (feasibility probes, 1 December 2026, apache/airflow, small sample, not paper numbers)
- Render Free: 16.5 to 19.8 s download plus read. 0.15 CPU, 512 MiB. Wake-up after idle 17.6 s (1 sample).
- Vercel Hobby (iad1): 8.4 to 8.8 s download plus read, read stage 2.6 s. Wake-up 1.85 s (1 sample).
- Peak memory about 140 to 157 MB per analysis on both.
- The git file list has about 1,950 more files than the zip (Airflow: 15,810 vs 13,857).
- HEAD moves between runs, so always pin a commit SHA.

## AI limits and behaviour
- Gemini free: 3.5 and 3.1 Flash Lite 15 per min, 250K tokens per min, 500 per day. 3.8, 3.6, 3, 2.5 Flash 5 per min, 20 per day. Gemma 4 26B and 31B 30 per min, 16K tokens per min, 14,400 per day. Daily quotas reset at midnight Pacific.
- Gemini sends no rate-limit headers. A pasted key once carried a hidden line break and caused HTTP 400: always strip non-visible characters from keys.
- Groq free, per model: 1,000 requests per day, 8K tokens per min, 200K tokens per day. Tokens are reserved by the max_tokens you ask for. The allowance refills continuously. Groq sends limits in headers.

## Vercel Hobby facts (official docs, read 1 to 2 December)
4 hours Active CPU, 360 GB-hours memory, 1,000,000 invocations per month; over the limit means 30 days without that feature. 2 GB and 1 vCPU, 300 s maximum. Request and non-streamed response limit 4.5 MB; streamed responses are exempt. Non-commercial personal use only.

## Where things are
- Keys: Windows user environment variables GEMINI_API_KEY and GROQ_API_KEY (set with a hidden prompt, never typed in a command).
- Old throwaway probes: GitHub repo dipesh26/repoai-probe, Render service repoai-probe, Vercel project repoai-probe-one. Their PROBE_KEY values are lost; they can be deleted.
- Not set up yet: Upstash account, GitHub token for the server.

## Habits that saved time
Never put a key in a command or in chat. curl needs https:// at the start. Use curl.exe for downloads, not Invoke-WebRequest in Windows PowerShell 5.1. Use a normal (non-administrator) PowerShell window.
