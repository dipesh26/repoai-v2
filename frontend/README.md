# RepoAI

Analyze any public GitHub repository or local project folder in the browser to view an overview, dependency map, setup guide, tech debt list, source files, and chat.

For developers: see [FRONTEND_GUIDE.md](FRONTEND_GUIDE.md) for internal architecture, data types, and backend hand-off details.

## Features

### Summary
- Displays repository name, default branch, short commit SHA, and star count (for GitHub repos).
- For GitHub repos, renders structured `insights.summary` sections (headings with bullet lists or paragraphs and inline code) when provided by the server, or `claims`, plus `repo.analysis.notes` (or `"AI overview unavailable"` if AI fails). For local folders, displays facts computed from the files (counts, languages, folders, dependencies) without repeating README text.
- Computes file count, main language, dependency count, tech debt count, a percentage language bar, top-level folder counts, "Start here" entry files, and top imported packages.

### Code Map
- Renders an interactive 2D force-directed graph (`react-force-graph-2d`) of up to 30 priority files using real parsed local imports (`parseResolvedImports`).
- Supports file search, zoom in/out/fit controls, hover tooltips, and node click actions (`Explain`, `Audit`, `Chat`, `Open`).
- Shows an on-screen notice when no resolvable local imports are detected in the scanned files.

### README
- Shows the repository's root `README.md` if present, or a short auto-generated fallback if missing.
- Includes `Preview` (rendered Markdown with GitHub relative link/image resolution) and `Code` (raw Markdown) toggles, plus `Copy` and `Download`.

### Setup
- Generates a step-by-step setup checklist from `package.json`, lockfiles, `requirements.txt`, `pyproject.toml`, `go.mod`, `pom.xml`, `.nvmrc`, `.python-version`, `runtime.txt`, `.env.example`/`.env.sample`/`.env.template`, `Dockerfile`, `docker-compose.yml`, `Makefile`, `prisma/schema.prisma`, `alembic.ini`, and README sections.
- Includes a Windows / Mac & Linux command toggle, copyable command boxes, persisted step checkboxes (`localStorage`), and a full dependencies table.

### Tech Debt
- For GitHub repos, displays the server's `techDebtItems` and lists only the checks reported in `techDebtChecks` (whole-repo structural checks).
- For local folders, runs client-side checks: secret-looking literals, broken relative/`@/` imports, circular imports, unused `package.json` dependencies (when all source files are scanned), missing lockfile, oversized source files (>100 KB), `TODO`/`FIXME`/`HACK`/`debugger`/`console.log` leftovers, missing test files, and `tsconfig.json` `"strict": false`.
- Filters findings by `all`, `critical`, `warning`, and `info`, lets you mark items resolved, and opens affected files at the reported line in the `Files` tab.

### Files
- Displays a searchable folder tree (up to 500 indexed files, with a truncation/cap notice when `totalFiles > 500` or the GitHub tree is truncated).
- Previews file contents with line numbers, line-wrap toggle, line highlighting, `Copy`, and `Ask AI`.
- Fetches GitHub file contents on demand from `raw.githubusercontent.com` at the analyzed `commitSha` with per-segment URI encoding.

### Chat
- Connects GitHub repositories to `POST {VITE_API_BASE_URL}/api/chat` and local folders to `POST {VITE_API_BASE_URL}/api/chat/local` via NDJSON streaming (`thinking`, `token`, `citation`, `check`, `done`, `error`), sending the last 8 conversation turns and optional `@` file attachment.
- Shows real server `thinking` steps, clickable `filename:start-end` citation chips (full path on hover) that open the `Files` tab at the cited lines, `not_indexed` re-analyze retry, and HTTP `429` `retryAfterS` handling.
- For local folders, asks for explicit consent (`Allow` / `Cancel`) before sending up to 5 scored non-sensitive text files (`<= 100,000` chars, skipping `.env*` except examples, `*.pem`, `*.key`, and key/secret patterns), keeps file contents in memory only, and shows `"Upload the folder again to chat"` after a page reload.
- Uses RepoAI server AI for chat even when an own key is saved in Settings.

### Accounts and History
- Supports Guest sessions (`sessionStorage`, merged into the account on sign-in) and signed-in accounts via Supabase Auth (Email/Password with Forgot Password reset, Google OAuth, GitHub OAuth) with cross-browser workspace sync (preserving in-memory local folder file contents during session merges).
- Sidebar groups workspaces into `Pinned` and `Recents` (capped at 15 sessions, preserving pinned) with search, pin/unpin, and cross-device delete tombstones.
- Logging out revokes the Supabase session (`POST /auth/v1/logout`) and clears local auth tokens.

### Settings
- Switches between `RepoAI AI` (default) and `Use your own key (optional)` (`OpenAI`, `Google Gemini`, `Groq`) with masked saved key, `"Remember on this device"` storage toggle (`sessionStorage` by default, `localStorage` when checked), automatic chat model selection on `Test key`, `Save` gated on a passing `Test key` (`"Key works"`), `Delete key` confirmation popup, and a note that own keys are not used for chat yet.

### Command Palette
- Opened with `Ctrl+K` / `Cmd+K` or header buttons to jump between Artifact tabs, the first 12 files, recent workspaces, sample repositories, themes, and AI settings.

### Themes
- Supports `System`, `Light`, and `Dark` themes, saved in `localStorage`.

### Not Finished Yet
- **Own-key chat**: Own-key mode in Settings is not used for chat yet; chat always uses RepoAI server AI.
- **Private GitHub repositories**: Not supported; only public repositories and local folders work.

## How It Works

1. Paste a public GitHub repository URL, click one of the `Try:` sample buttons, or upload a local folder.
2. If analysis takes longer than 400 ms, a compact progress modal displays the real current step, live file counts, and elapsed time (with `Cancel` to abort in-flight requests, or `Retry`/`Close` on errors).
3. For GitHub URLs, the frontend calls `POST {VITE_API_BASE_URL}/api/repos/analyze` and reads an NDJSON stream (`stage`, `progress`, `repo`, `insights`, `insights_error`, `done`, `error`). As soon as the `repo` event arrives, the browser hydrates `dependencies`, `packageJson`, `setupInfo`, `artifacts.setup`, and `artifacts.summarize` from `repo.rawFiles` and opens the workspace while AI `insights` stream in.
4. For local folders, the browser reads and analyzes files directly using the browser `File` API; chat sends up to 5 non-sensitive text files to `POST {VITE_API_BASE_URL}/api/chat/local` only after explicit user consent.
5. **Where AI is used**: Server AI for `Summary` overview/insights (or an optional external API key in Settings for overview insights) and server AI for `Chat` (`POST /api/chat` and `POST /api/chat/local`).
6. **Where AI is not used**: File indexing, language breakdown, dependency parsing, setup guide extraction, tech debt checks, and Code Map layout all run deterministically.

## Tech Stack

- **Framework**: React 18, TypeScript 5.8, Vite 7 (`@vitejs/plugin-react-swc`)
- **Routing**: `react-router-dom` 6
- **Styling & UI**: Tailwind CSS 3, Radix UI, `lucide-react`, `framer-motion`, `cmdk`, `react-resizable-panels`, `sonner`
- **Visualization**: `react-force-graph-2d`
- **Auth & Database**: Supabase Auth and Postgres REST API (called via browser `fetch`)
- **Hosting**: Static SPA deployment (configured for Vercel in `vercel.json`)

## Getting Started

### Prerequisites
- Node.js (v18+ recommended; built and verified with Node v26.14.0)
- npm (or Bun)

### 1. Clone and Install

Windows PowerShell:
```powershell
git clone <your-repo-url>
cd RepoAI
npm install
```

Mac / Linux:
```bash
git clone <your-repo-url>
cd RepoAI
npm install
```

### 2. Environment Variables

Copy `.env.example` to `.env` and fill in your Supabase project values (leave them empty if you only want local-only guest/browser fallback mode):

Windows PowerShell:
```powershell
Copy-Item .env.example .env
```

Mac / Linux:
```bash
cp .env.example .env
```

`.env.example`:
```env
VITE_SUPABASE_URL=
VITE_SUPABASE_ANON_KEY=
VITE_API_BASE_URL=
```

### 3. Run and Build

Windows PowerShell and Mac / Linux:
```bash
npm run dev      # Starts dev server on http://localhost:8080
npm run build    # Creates production bundle in dist/
npm run preview  # Previews production bundle locally
npm run lint     # Runs ESLint
```

### What a Good Result Looks Like
- `npm run dev` serves the landing page at `http://localhost:8080`.
- Pasting `https://github.com/facebook/react` (or clicking a `Try:` pill) opens the split-pane Workspace with all 6 artifact tabs (`Summary`, `Code Map`, `README`, `Setup`, `Tech Debt`, `Files`) and the `Chat` panel.
- `npm run build` completes with exit code 0 and outputs `dist/`.

## Supabase Setup

1. Open your Supabase project's **SQL Editor** and run:
   - `supabase/workspace_sessions.sql` — creates `public.workspace_sessions` with Row-Level Security so users can only access their own sessions.
   - `supabase/delete_user.sql` — creates the `public.delete_user()` RPC so authenticated users can permanently delete their account.
2. In **Authentication -> Providers**, enable:
   - **Email** (for email/password sign-up and sign-in)
   - **Google** (optional, for Google OAuth)
   - **GitHub** (optional, for GitHub OAuth)
3. In **Authentication -> URL Configuration**, add your app URLs to **Redirect URLs**:
   - `http://localhost:8080`
   - Your deployed production URL (for example, `https://your-app.vercel.app`)

## Using AI

1. Open **AI Engine Settings** from the Workspace top bar or Command Palette (`Ctrl+K` / `Cmd+K`).
2. Choose either:
   - **RepoAI AI** (default): Uses the server AI when connected, or automatic local fallback in the browser. No API key needed.
   - **Use your own key (optional)**: Choose **OpenAI**, **Google Gemini**, or **Groq**, paste your own API key, optionally check **Remember on this device**, click **Test key** (or press `Enter`) until `"Key works"` appears, then click **Save** (`Save` stays disabled until the key passes **Test key** for that provider, and the app automatically selects a suitable chat model from the provider's model list).
3. Your API key is stored in `sessionStorage` by default (or `localStorage` if **Remember on this device** is checked), is never saved to Supabase, and is cleared only on **Delete key** or **Delete account** (it is kept on logout).
4. When using your own key (`USE_BACKEND_AI_PROXY = false` in `src/config.ts`), requests go directly from your browser to that provider's API using request headers (`Authorization` or `x-goog-api-key`, never in URLs). The app sends repository metadata, sample file paths, dependency names, an excerpt of `README.md` (for Summary), and your chat prompt (with any `@` attached file path).

## Limits

- **Indexed files**: Capped at 500 files per repository (excluding `node_modules/` and `.git/` for local folders, and `node_modules/` for GitHub).
- **GitHub API rate limit**: Unauthenticated GitHub REST requests are limited to 60 requests per hour per IP (each repo analysis uses 3 REST API calls plus raw file downloads).
- **GitHub source scan**: Only root `README.md`, 15 root manifest/config files, and up to 10 source files under 80 KB are downloaded during initial analysis.
- **Local folder file reading**: Only text/config files under 100 KB (excluding `.env`) have their contents read into memory.
- **Saved workspaces**: Up to 15 sessions are persisted; synced sessions trim `files` to 150 entries without file contents and strip `rawFiles` and `insights.fileDescriptions`.
- **Repo sizes tested**: Not formally benchmarked yet.

## Privacy

- **Uploaded local folders**: Parsed in the browser via the File API; up to 12 selected non-secret files are sent to the RepoAI server (and Groq or Google) for the summary and README, and up to 5 per chat question. Secret files (`.env*`, `*.pem`, `*.key`, and files containing keys) are never sent.
- **Browser storage**: Theme, AI provider settings/API keys, auth tokens, fallback local accounts, and cached workspace sessions are stored in `localStorage` (or `sessionStorage` for guest sessions).
- **Supabase storage**: When signed in, your email, name/avatar metadata, and up to 15 trimmed workspace sessions (repo metadata, up to 150 file paths without file contents, and chat messages) are stored in Supabase.
- **Log out**: Clears the active user and Supabase tokens from `localStorage` in the current browser. It does not delete your Supabase account or saved sessions.
- **Delete account**: Calls `public.delete_user()` in Supabase to delete your user record (cascading to `workspace_sessions`) and removes your local session and account data from `localStorage`.

## Project Structure

- `index.html` — HTML entry point
- `vite.config.ts` — Vite dev/build configuration
- `vercel.json` — SPA rewrite configuration for Vercel
- `supabase/workspace_sessions.sql` — Supabase table and RLS policies for session sync
- `supabase/delete_user.sql` — Supabase RPC function for self-service account deletion
- `src/pages/Index.tsx` — Landing and workspace view controller
- `src/hooks/useAuth.ts` — Supabase HTTP auth and local fallback auth state
- `src/hooks/useWorkspaceStore.ts` — Workspace session state and Supabase sync
- `src/hooks/useTheme.ts` — System/Light/Dark theme hook
- `src/lib/repoAnalyzer.ts` — GitHub and local folder analysis, setup, tech debt, and graph builder
- `src/lib/aiClient.ts` — Built-in synthesizer and BYOK OpenAI/Gemini/Groq client
- `src/lib/workspaceSync.ts` — Supabase REST client for `workspace_sessions`
- `src/components/AIConfigContainer.tsx` — URL input, folder upload, and sample repo buttons
- `src/components/DependencyGraph.tsx` — 2D interactive Code Map component
- `src/components/workspace/` — Workspace layout, chat, 6-tab artifact pane, command palette, settings, and Markdown renderer

## Roadmap

| Feature | Current State | Planned Backend Status |
|---|---|---|
| GitHub Repo Indexing & Overview | Connected to `POST /api/repos/analyze` NDJSON stream | Connected to backend |
| Code Map & Tech Debt (GitHub) | Computed by backend (`graphData`, `techDebtItems`, `techDebtChecks`) | Connected to backend |
| Local Folder Analysis | Browser `FileList` + deterministic TypeScript analysis | Kept in browser for privacy |
| Chat | Browser BYOK or local template fallback | Move to backend `/api/chat` with full file context and conversation history |
| Auth & Session Sync | Supabase Auth + `workspace_sessions` table | Connected to Supabase |

## Author

Dipesh Mahajan — M.Tech Project.

## Credits

Built with React, TypeScript, Vite, Tailwind CSS, Radix UI, Lucide Icons, Framer Motion, cmdk, react-force-graph-2d, react-resizable-panels, Sonner, and Supabase.

## Change log

- **2026-12-29**: Fixed sidebar history ordering and pinning (`src/lib/sessionOrder.ts`, `src/hooks/useWorkspaceStore.ts`, `src/lib/workspaceSync.ts`, `src/components/workspace/WorkspaceLayout.tsx`, `src/pages/Index.tsx`): sorted pinned sessions by `pinnedAt` descending and unpinned sessions by `createdAt` descending (never `updatedAt`), added idempotent legacy migration preserving visible order and tombstones, used `updatedAt` last-write-wins only for sync merges without repo-name deduplication, and updated the 15-session limit to evict the oldest unpinned session (or show a plain message without deleting anything if all 15 are pinned).
