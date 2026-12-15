# RepoAI: decisions, results and where things are
Last updated: 14 December 2026 (after the laptop reset). Contains no secrets. Keep a copy somewhere that survives a reset.

## Project
RepoAI: paste a public GitHub link, get a verified overview, dependency map, file viewer and chat. M.Tech final year project, public on a free tier, paper later. Zero budget. Windows laptop.
"Verified" means named files, functions and imports exist. Never say "guaranteed correct". Unchecked claims are not shown.

## Decisions (numbers are stable, do not reopen without a real problem)
1. Audience: you plus public visitors. Reference user: open-source contributor.
2. Public, on a free-tier host.
3. Your own Gemini and Groq keys, server-side only, never in the browser or in chat.
4. Baseline comparison is a separate evaluation (time, tokens, correct claims), not on the product screen.
5. No hard size limit by design. Real limit is measured. Airflow (13,846 files) is the 10,000-file test repo.
6. Three saved repos under "Try:". Click fills the box and starts the analysis. Any analysis of those repos returns the saved result. The cache is not directly open.
7. Sources: public github.com links, plus folder upload (no zip).
8. Too-big repos get a partial analysis with a visible note on what was skipped. Only checked claims are shown.
9. Upload: browser filters (node_modules, .git, binaries, large files, secret files) and shows a "Reading folder" step with a file count. Server only reads and parses, never runs code, stores nothing.
10. Upload results live only in the browser session. Never in the shared cache. The viewer reads the local folder. Not in paper speed numbers unless tested separately.
11. Upload screen and Privacy page say code is sent to the AI providers.
12. Chat is stateless: the browser picks snippets and sends only those. Answers cite file and lines. History is session-only. Same method for GitHub in v1. Embeddings only if retrieval misses too often.
13. Saved repos show saved date, commit and a "saved result" note. No fake waiting. Paper numbers come only from a cache-bypassing evaluation mode.
14/16. Free-tier limits come from your own dashboards and live in a config file. Each run logs the limits it used.
15. Public GitHub results are cached by repo and commit. Uploads never are.
17. Terms: 18+, not for EEA, UK or Switzerland on the free service, consent checkbox before the first upload. No geo-blocking.
18. Part of the daily Gemini quota is reserved for your testing and evaluation (proposed: 10 of 20 and 250 of 500).
19. Hugging Face is out (Docker Spaces are paid).
20. Render test region was Virginia.
21. Main host: Vercel Hobby. Fallback: Render Free.
22. Pin the commit SHA on every run. The git file list decides which files exist. The zip is only a source of content.
23. Upload goes in batches under about 4 MB each (Vercel Hobby request limit). The browser merges results.
24. Models: gemini-3.5-flash-lite is the default. gemini-3.1-flash-lite is a second 500-a-day pool. gemini-3.6-flash works but was slow. gemini-3.8-flash is out of the plan (503 errors). Groq: openai/gpt-oss-120b, openai/gpt-oss-20b, qwen/qwen3.8-27b.
25. Model chains live in a config file. Each run logs which model answered.
26. Storage: Upstash Redis Free for counters, visitor limits and the result cache. The 3 saved results ship as files inside the deployment. Never add a payment method to Upstash.

## Measured (feasibility probes, 1 December 2026, apache/airflow, small sample, not paper numbers)
- Laptop: zip 90.7 MB downloads in about 10.7 s (curl and Python). Windows PowerShell 5.1 Invoke-WebRequest was far slower (452 s); do not use it for downloads.
- Render Free: 16.5 to 19.8 s download plus read. Host reported 0.15 CPU, 512 MiB. Wall time about 6.7x CPU time. Wake-up after idle: 17.6 s (1 sample).
- Vercel Hobby (iad1): 8.4 to 8.8 s download plus read, read stage 2.6 s. 2 CPUs visible. Wake-up 1.85 s (1 sample).
- Peak memory about 140 to 157 MB per analysis on both.
- Git file list has about 1,950 more files than the zip (Airflow: 15,810 vs 13,857). The zip leaves out files in dev, scripts and similar folders.
- 50 raw file downloads did not use GitHub REST rate limit. Unauthenticated REST limit is 60 per hour per IP, shared on Render. Use a server-side token (5,000 per hour).
- HEAD moves between runs, so always pin a commit SHA.

## AI limits and behaviour (your dashboards, and tests of 1 to 2 December)
- Gemini free: 3.5 Flash Lite and 3.1 Flash Lite 15 per min, 250K tokens per min, 500 per day. 3.8, 3.6, 3, 2.5 Flash 5 per min, 20 per day. 2.5 Flash Lite 10 per min, 20 per day. Gemma 4 26B and 31B 30 per min, 16K tokens per min, 14,400 per day. Daily quotas reset at midnight Pacific (about 1:30 PM IST in winter, 12:30 PM in summer).
- Gemini sends no rate-limit headers. 3.8 Flash returned 503 "high demand". 3.6 Flash took 20.6 s for a one-word reply (84 thinking tokens). Flash Lite models answer in about 1.2 s.
- Groq free, per model: 1,000 requests per day, 8K tokens per min, 200K tokens per day (30 per min on gpt-oss and qwen). Tokens are reserved by the max_tokens you ask for. The allowance refills continuously.
- A pasted Gemini key once carried a hidden line break and caused HTTP 400. Always strip non-visible characters from keys.

## Vercel Hobby facts (official docs, read 1 to 2 December)
- 4 hours Active CPU, 360 GB-hours memory, 1,000,000 invocations per month. Going over means waiting 30 days for that feature.
- 2 GB and 1 vCPU per function, 300 s maximum. I/O waits do not count as Active CPU. 1,024 file descriptors shared.
- Request body and non-streamed response limit: 4.5 MB. Streamed responses are exempt. Python functions can stream (FastAPI StreamingResponse).
- Hobby is for non-commercial personal use only. Terms say Vercel may change or discontinue it. Student project with no revenue likely qualifies; only Vercel can confirm.
- Vercel Blob Hobby: 1 GB, 10,000 reads, 2,000 writes per month. Upstash Redis Free: about 256 MB, 500,000 commands per month, 10 GB bandwidth, no card.

## Provider data terms (read 1 December; re-check the live pages)
- Gemini free tier: content may be used to improve Google products and reviewed by humans. Paid services only for users in EEA, UK, Switzerland. 18+. Terms mention professional or business purposes.
- Groq: no retention by default; up to 30 days of logs for abuse or errors; Zero Data Retention can be turned on in Data Controls. Training statement not on the docs page; check Groq's terms.

## Done
Step 0 feasibility (laptop, Render, Vercel). Part C key and model checks (Groq and Gemini verified). Research: Vercel limits and terms, storage, Hugging Face, streaming docs.

## Pending
1. Test package on Vercel: real parser (tree-sitter), live progress streaming, two analyses at once. Fallback for streaming: step-chaining, browser calls short endpoints in turn.
2. Optional: question to Vercel support about Hobby terms.
3. Idea: one key that discovers and rotates across models. Needs probing and ranking, not blind rotation; log the model that answered.
4. Then: written plan for approval (no app code before approval), then build in small steps.

## Where things are
- Keys: Windows user environment variables GEMINI_API_KEY and GROQ_API_KEY (set with a hidden prompt, never typed in a command).
- GitHub repo: dipesh26/repoai-probe (folders render and vercel). Throwaway probes.
- Render service repoai-probe (Free, Virginia): https://repoai-probe.onrender.com. Its PROBE_KEY value is lost; replace it only if we re-run that probe.
- Vercel project repoai-probe-one (Hobby, root folder vercel, region iad1): https://repoai-probe-one.vercel.app. Same note about PROBE_KEY.
- Not set up yet: Upstash account, GitHub token for the server, the real app.

## Habits that saved time
- Never put a key in a command or in chat. Use a hidden prompt.
- curl needs https:// at the start of the address.
- Use curl.exe for downloads, not Invoke-WebRequest in Windows PowerShell 5.1.
- Use a normal (non-administrator) PowerShell window.
