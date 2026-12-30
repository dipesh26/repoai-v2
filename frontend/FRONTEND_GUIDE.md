# RepoAI Frontend Architecture & Backend Hand-Off Guide

This document describes the **actual implemented frontend** of RepoAI as read directly from the source code. Everything here reflects the exact files, functions, types, requests, and UI behaviors currently in the repository.

## Change log
- **2026-12-29**: Redesigned the desktop collapsed Artifact Pane rail (`src/components/workspace/WorkspaceLayout.tsx`): widened to `52px` matching the pane surface (`bg-[#fcfcfd] dark:bg-[#212124]`) and border, kept the expand button at the top, added a vertical column of the six tab icons (`Summary`, `Code Map`, `README`, `Setup`, `Tech Debt`, `Files`) with Radix `Tooltip` labels, `aria-label`s, keyboard focus rings, a subtle marker on the last-active tab, click-to-open-and-switch behavior, and reduced-motion-safe transitions while leaving mobile Chat/Artifacts switching unchanged (`src/components/workspace/WorkspaceLayout.tsx`; Change log).
- **2026-12-29**: Extracted and redesigned `WorkspaceSidebar` (`src/components/workspace/WorkspaceSidebar.tsx`, mounted from `src/components/workspace/WorkspaceLayout.tsx`) with no horizontal overflow (`overflow-x-hidden`, `min-w-0`), keyboard-accessible row selection (`<button>` sibling to `DropdownMenuTrigger` with `focus-visible` rings and `aria-current="page"`), refined active/pinned/recent row styling with section counts and filter clear button, quick `+` New Repository button on the collapsed desktop rail, and preserved ordering, pinning, filter, mobile slide-over, and Radix `DropdownMenu` Portal behavior (`src/components/workspace/WorkspaceSidebar.tsx`, `src/components/workspace/WorkspaceLayout.tsx`; Change log).
- **2026-12-29**: Replaced the hand-made sidebar item `...` menu in `WorkspaceLayout.tsx` with Radix `DropdownMenu` (`DropdownMenuContent` using `DropdownMenuPrimitive.Portal`, `modal={false}`, `avoidCollisions`, `collisionPadding={8}`, `max-h-[var(--radix-dropdown-menu-content-available-height)] overflow-y-auto`, and `z-[60]`) plus window capture-phase `scroll` and `resize` listeners so bottom items flip upward without clipping or inner scrollbars (unless the viewport is too short either way) and the menu closes on any outside click, Escape, scroll, window resize, or opening another item's menu (`src/components/workspace/WorkspaceLayout.tsx`; Change log).
- **2026-12-29**: Fixed sidebar history ordering and pinning stability (`src/lib/sessionOrder.ts`, `src/hooks/useWorkspaceStore.ts`, `src/lib/workspaceSync.ts`, `src/components/workspace/WorkspaceLayout.tsx`, `src/pages/Index.tsx`, `src/lib/sessionOrder.test.ts`): added stable `createdAt` (immutable) and `pinnedAt` (set on pin, cleared on unpin) fields, sorted pinned sessions by `pinnedAt` desc and unpinned sessions by `createdAt` desc (never sorting by `updatedAt`), added idempotent legacy migration preserving visible order and tombstones, switched `mergeSessions` to `updatedAt` last-write-wins without `repo.fullName` deduplication so re-analysing a repo adds a new top entry, and updated the 15-session limit to evict only the oldest unpinned session (showing a plain message instead of deleting anything when all 15 are pinned) (`Change log`, Section 2).
- **2026-12-27**: Connected GitHub chat to `POST /api/chat` and local folder chat to `POST /api/chat/local` NDJSON streams (`thinking`, `token`, `citation`, `check`, `done`, `error`), removed fixed template steps and `"Basic mode"` labels, added `not_indexed` re-analyze retry and HTTP 429 `retryAfterS` handling, added clickable `filename:start-end` citation buttons (merged/deduped, full path on hover, opening `Files` tab at cited lines), added local folder consent dialog + secret filtering + 5-file scoring + `"Upload the folder again to chat"` reload guard, preserved in-memory local `repo.files` content in `mergeSessions`, updated Summary tab to render `insights.summary` sections with inline `<code>` and no model/AI label, made local folder `"What it is"` file-facts only, and added Settings own-key chat notice (`src/lib/aiClient.ts`, `src/components/workspace/WorkspaceChat.tsx`, `src/components/workspace/WorkspaceLayout.tsx`, `src/components/workspace/ArtifactPane.tsx`, `src/components/workspace/SettingsModal.tsx`, `src/hooks/useWorkspaceStore.ts`, `src/pages/Index.tsx`; Change log, Sections 1, 4, 5, 7, 8).
- **2026-12-26**: Connected GitHub repository analysis to `POST /api/repos/analyze` NDJSON stream (`analyzeGitHubRepo`, `createBackendProgressMapper`), gated `x-access-key` behind `import.meta.env.DEV`, hydrated browser-computed fields (`dependencies`, `packageJson`, `setupInfo`, `artifacts.setup`, `artifacts.summarize`) from `rawFiles`, opened workspace on `repo` event and updated `insights` / `insightsError` (`"AI overview unavailable"`) in-stream without rendering `insights.purpose` or `"Basic mode"`, restricted `fetchGitHubFileContent` to `commitSha`, restricted GitHub Tech Debt checks list to `repo.techDebtChecks`, displayed `repo.analysis.notes`, stripped `rawFiles` and `insights.fileDescriptions` in `trimSessionForStorage`, and added `https://repoai-v2.vercel.app` to `vercel.json` CSP `connect-src` (`src/lib/repoAnalyzer.ts`, `src/services/backendProgressMapper.ts`, `src/hooks/useWorkspaceStore.ts`, `src/pages/Index.tsx`, `src/components/workspace/ArtifactPane.tsx`, `src/lib/workspaceSync.ts`, `vercel.json`; Change log, Sections 1, 3, 5, 8).
- **2026-12-21**: Removed `size === 0` early rejection in `analyzeGitHubRepo` so tiny repos with `size === 0` proceed to `/git/trees` and only empty trees (`409`, `404`, or `0` blobs) fail with `"Nothing to analyse"` (`src/lib/repoAnalyzer.ts`, `FRONTEND_GUIDE.md`; Change log, Section 1).
- **2026-12-21**: Re-tested `B-13` empty GitHub repository in live Chrome with `https://github.com/xdmjun/wxappUnpacker` (`size: 0`); confirmed `"Nothing to analyse"` / `"This repository has no files."` (`FRONTEND_GUIDE.md`; Change log, Section 1).
- **2026-12-21**: QA status updated: B-04, B-05, B-06, B-23 verified manually; B-13 empty GitHub repo pending retest (`FRONTEND_GUIDE.md`; Change log, Section 1).
- **2026-12-21**: Re-verified `B-01`, `B-11`, `B-12`, `B-13` (URL normalization + empty folder), `B-14` (`Control+k` / `Control+Shift+K` + AuthModal), `B-18`, `B-20` (`app/[id]/page.tsx`), `B-21` (`@[id]`), and `B-25` (`.env` / `.env.local`) in live Chrome (`FRONTEND_GUIDE.md`; Change log, Section 1).
- **2026-12-21**: Added live per-step elapsed timing (`tabular-nums`) to the single rolling status line in `LoadingModal.tsx` (`src/components/LoadingModal.tsx`; Change log).
- **2026-12-21**: Simplified `LoadingModal` to a clean single-surface layout (inline `"Analysing owner/repo"` header + quiet `tabular-nums` elapsed seconds, unboxed rolling status line with `16px` SVG ring spinner, and quiet `Cancel` footer) (`src/components/LoadingModal.tsx`; Change log, Section 1).
- **2026-12-21**: Redesigned `LoadingModal` visuals and failure screens (`min(92vw, 380px)` layered card, blurred backdrop, repo/folder chip, inset status well with custom SVG ring spinner + completion check morph, thin segmented stage indicator, failure states with live countdowns and collapsible `Details` + `Copy`, and `import.meta.env.DEV`-only `?loadingPreview=...` previews) (`src/components/LoadingModal.tsx`, `src/pages/Index.tsx`, `src/lib/repoAnalyzer.ts`, `src/services/types.ts`, `src/services/backendProgressMapper.ts`; Change log, Section 1).
- **2026-12-21**: Rebuilt the loading experience with real event-driven progress (`src/services/types.ts`, `src/services/progress.ts`, `src/services/backendProgressMapper.ts`, `src/lib/repoAnalyzer.ts`, `src/components/LoadingModal.tsx`, `src/pages/Index.tsx`, `src/hooks/useWorkspaceStore.ts`, `src/components/workspace/WorkspaceChat.tsx`, `src/components/workspace/ArtifactPane.tsx`): 400 ms modal delay threshold, single rolling status line with real counts and elapsed seconds, error state with `Retry`/`Close` and GitHub `x-ratelimit-reset` parsing, and collapsible `"Analysed in X.X s"` step list in chat (`Change log`, Sections 0, 1, 5, 8).
- **2026-12-21**: Placed `"Remember on this device"` on the left and `"Test key"` (with `"Delete key"`) on the right in a single row below the API key input (`src/components/workspace/SettingsModal.tsx`; Change log).
- **2026-12-21**: Gated Settings `Save` button on a successful `Test key` for the exact provider and key (`SettingsModal.tsx`, `aiClient.ts`: HTTP 200 with usable chat models returns `"Key works"`, editing key or changing provider resets verification and disables `Save`, pressing `Enter` in the key input triggers `Test key`, and opening Settings with an already-saved key keeps `Save` disabled until re-tested; Change log, Section 1).
- **2026-12-21**: Redesigned Settings own-key UI and backend proxy prep (`src/config.ts` with `USE_BACKEND_AI_PROXY = false`, automatic provider model selection on `Test key`/`Save` with no UI model field, `Test key` and `Delete key` under the key input, `"Are you sure you want to delete your key?"` popup with `"Key deleted"` toast, standardized `"Invalid API key. Please pass a valid API key."` / rate-limit / network errors, removed warning/notice banners, and kept stored key across logout while clearing on `Delete key` and `Delete account`) (`src/config.ts`, `src/lib/aiClient.ts`, `src/components/workspace/SettingsModal.tsx`, `src/components/workspace/WorkspaceChat.tsx`, `src/components/workspace/ArtifactPane.tsx`, `src/components/workspace/WorkspaceLayout.tsx`, `src/hooks/useAuth.ts`; Change log, Sections 0, 1, 6, 7).
- **2026-12-21**: Hardened Settings own-key mode (`"RepoAI AI"` default vs `"Use your own key (optional)"`, `sessionStorage` default + `"Remember on this device"`, masked key display, `"Delete key"` confirmation, logout/delete-account key clearing, `"anthropic"` removal, custom model field, `"Basic mode, answers not checked against the code"` notices, and `vercel.json` CSP `connect-src`) (`src/lib/aiClient.ts`, `src/components/workspace/SettingsModal.tsx`, `src/components/workspace/WorkspaceChat.tsx`, `src/components/workspace/ArtifactPane.tsx`, `src/components/workspace/WorkspaceLayout.tsx`, `src/hooks/useAuth.ts`, `vercel.json`, `.env.example`; Change log, Sections 1, 5, 6, 7).
- **2026-12-21**: Fixed stale `FRONTEND_GUIDE.md` entries in Part 2 (`signOut` calls `POST /auth/v1/logout`) and Part 7 (`Code Map` uses `parseResolvedImports` over scanned files rather than guessed folder/rootNode edges) (`FRONTEND_GUIDE.md`; Change log, Section 2, Section 7).
- **2026-12-21**: Removed the mobile-only 3-chip capability strip (`Code Map`, `AI Docs`, `Repo Chat`) from `HeroSection.tsx` (`src/components/HeroSection.tsx`; Section 1).
- **2026-12-21**: Redesigned `HeroSection.tsx` for mobile viewports (`< md`) while keeping `md:` and desktop unchanged: preserved `pt-40` (`pt-36` on `max-height:700px`) clearance below the `h-32` top scroll-fade overlay, added mobile-only ambient glow, `AI Codebase Intelligence` eyebrow pill, `28px` 2-line headline (`instantly` on its own line on `< sm`), constrained subheading, and 3-chip capability strip (`Code Map`, `AI Docs`, `Repo Chat`) (`src/components/HeroSection.tsx`; Section 0, Section 1).
- **2026-12-21**: Increased mobile hero top padding to `pt-40` in `HeroSection.tsx` (`src/components/HeroSection.tsx`; Section 1).
- **2026-12-21**: Refined mobile landing spacing (`pt-24` below header + tighter `max-height:700px` hero rhythm), `14px` URL input font on narrow screens so the full placeholder fits, and >=4.5:1 contrast on the disabled Analyze button (`src/components/HeroSection.tsx`, `src/components/AIConfigContainer.tsx`; Section 1).
- **2026-12-21**: Polished mobile layout across all screens (Parts 1–7): added `viewport-fit=cover, interactive-widget=resizes-content` in `index.html`, `100dvh` + `visualViewport` flex-column shell in `WorkspaceLayout`, dedicated mobile drawer header row + 44px touch targets, single-row horizontally scrollable suggestion chips with fade + compact 44px-button composer in `WorkspaceChat`, sticky scrollable Artifact tabs with active scroll-into-view + fade + mobile Files split, compact mobile `HeroSection`/`AIConfigContainer`/`WorkflowSection`/`AboutSection`/`Footer` (hiding `Ctrl+K` hint on touch devices), and 320px-safe bottom-sheet modals (`index.html`, `src/pages/Index.tsx`, `src/components/HeroSection.tsx`, `src/components/AIConfigContainer.tsx`, `src/components/FloatingNavbar.tsx`, `src/components/WorkflowSection.tsx`, `src/components/AboutSection.tsx`, `src/components/Footer.tsx`, `src/components/workspace/WorkspaceLayout.tsx`, `src/components/workspace/WorkspaceChat.tsx`, `src/components/workspace/ArtifactPane.tsx`, `src/components/DependencyGraph.tsx`, `src/components/workspace/SettingsModal.tsx`, `src/components/HelpShortcutsModal.tsx`; Section 1).
- **2026-12-19**: Updated `FRONTEND_GUIDE.md` with live browser verification statuses (`Verified in browser` vs `Not run`) for all Batch 1–3 fixes (`FRONTEND_GUIDE.md`; Section 1).
- **2026-12-19**: Added Forgot Password & Password Reset flow (`requestPasswordReset`, `updatePassword`, `type=recovery` hash handling, `AuthForm` `"forgot"` / `"reset"` modes) (`src/hooks/useAuth.ts`, `src/components/auth/AuthForm.tsx`, `src/components/auth/AuthModal.tsx`, `src/components/FloatingNavbar.tsx`; Sections 1, 2, 5).
- **2026-12-19**: Changed Vite dev server `host` from `"::"` to `true` so IPv4 LAN connections print and bind reliably (`vite.config.ts`; Section 0).
- **2026-12-19**: Tightened Artifact tab padding/gap (`px-2`, `gap-1`, `text-[11px]`) and exposed thin horizontal scrollbar + wheel scroll on `ArtifactPane` (`src/components/workspace/ArtifactPane.tsx`; Section 1).
- **2026-12-19**: Removed the `?` Help & Shortcuts button from `WorkspaceLayout` header (`src/components/workspace/WorkspaceLayout.tsx`, `src/pages/Index.tsx`; Section 1).
- **2026-12-19**: Batch 3 fixes: migrated `CommandPalette` and `AuthModal` to Radix `Dialog` (Escape, focus trap, scroll lock), made Artifact tabs horizontally scrollable without truncation, added pre-hydration dark theme script in `index.html`, persisted Setup checkboxes in `localStorage["repoai-setup-steps-v1"]`, kept `ArtifactPane` mounted on mobile view switch, added Tech Debt resolve toggle UI, and fixed all 12 ESLint errors + hook dependency warnings (`index.html`, `src/components/auth/AuthModal.tsx`, `src/components/workspace/CommandPalette.tsx`, `src/components/workspace/ArtifactPane.tsx`, `src/components/workspace/WorkspaceLayout.tsx`, `src/components/AIConfigContainer.tsx`, `src/components/DependencyGraph.tsx`, `src/components/ui/command.tsx`, `src/components/ui/textarea.tsx`, `src/lib/repoAnalyzer.ts`, `tailwind.config.ts`, `src/hooks/useWorkspaceStore.ts`, `src/components/ChatAgent.tsx`; Sections 1, 6).
- **2026-12-19**: Batch 2 fixes: sanitized MarkdownRenderer link/image schemes (`http:`, `https:`, `mailto:`, `#`, relative only) with `rel="noopener noreferrer"`, moved Gemini API key to `x-goog-api-key` header, added `POST /auth/v1/logout` on sign-out, blocked all `.env*` reads except `.env.example`/`.env.sample`/`.env.template` on folder upload, removed 8-char password restriction on Sign In, merged guest sessions on sign-in, added `deletedAt` tombstones for cross-device deletion, and enforced 15-session limit preserving pinned sessions (`src/components/workspace/MarkdownRenderer.tsx`, `src/lib/aiClient.ts`, `src/hooks/useAuth.ts`, `src/lib/repoAnalyzer.ts`, `src/components/auth/AuthForm.tsx`, `src/lib/workspaceSync.ts`, `src/hooks/useWorkspaceStore.ts`; Sections 1, 2, 3, 6).
- **2026-12-19**: Batch 1 fixes: surfaced external AI provider errors without local fallback, switched Code Map to real parsed imports, scoped Tech Debt messages to scanned files and skipped unused-deps on partial scans, added truncation/cap notices and full local language breakdown, added analysis `AbortController` + Cancel button, aborted chat stream on repo/session switch, unified GitHub URL parsing + empty repo/folder errors, URI-encoded raw file paths, and broadened `@` file mention matching (`src/lib/aiClient.ts`, `src/lib/repoAnalyzer.ts`, `src/components/DependencyGraph.tsx`, `src/components/workspace/ArtifactPane.tsx`, `src/components/workspace/WorkspaceChat.tsx`, `src/components/workspace/WorkspaceLayout.tsx`, `src/components/AIConfigContainer.tsx`, `src/components/LoadingModal.tsx`, `src/pages/Index.tsx`; Sections 1, 3, 4, 5).
- **2026-12-19**: Updated `README.md`, added `.env.example`, and added the `README.md` standing rule to `.agents/rules/frontend-guide.md` (`README.md`, `.env.example`, `.agents/rules/frontend-guide.md`; Section 0).
- **2026-12-19**: Added workspace rule `.agents/rules/frontend-guide.md` to enforce `FRONTEND_GUIDE.md` updates (`.agents/rules/frontend-guide.md`; Section 0).
- **2026-12-19**: Initialized `FRONTEND_GUIDE.md` and added standing Change log section (`FRONTEND_GUIDE.md`; Sections 0–8).

---

## 0. Tech Stack, Install & Run Commands, Folder Structure

### Tech Stack
| Layer | Technology / Library | Version (`package.json`) | Notes |
|---|---|---|---|
| Framework | React + TypeScript | `react@^18.3.1`, `typescript@^5.8.3` | Built with Vite + `@vitejs/plugin-react-swc` (`^3.11.0`) |
| Bundler / Dev Server | Vite | `^7.3.0` | Runs on port `8080`, `host: true` (`vite.config.ts`) |
| Routing | `react-router-dom` | `^6.30.1` | Only `/` (`Index`) and `*` (`NotFound`) |
| Styling | Tailwind CSS + `tailwindcss-animate` | `^3.4.17` | Class-based dark mode (`document.documentElement.classList`) |
| UI Primitives | Radix UI + shadcn/ui + `lucide-react` | `lucide-react@^0.462.0` | Icons, resizable panels (`react-resizable-panels@^2.1.9`) |
| Animation | `framer-motion` | `^12.23.26` | Modals, theme pill, workflow transitions |
| Command Palette | `cmdk` | `^1.1.1` | `Ctrl+K` / `Cmd+K` modal |
| Graph Visualization | `react-force-graph-2d` | `^1.29.0` | Canvas 2D force-directed graph (`react-force-graph-3d` & `three` installed but unused) |
| Notifications | `sonner` + Radix Toast | `sonner@^1.7.4` | Toasts for auth, sync, copy, errors |
| Data Fetching | Direct `fetch()` | Native browser | `@tanstack/react-query@^5.83.0` is mounted in `App.tsx` but no queries use it |
| Auth & DB | Supabase REST + Auth HTTP API | Direct `fetch()` | No `@supabase/supabase-js` SDK installed; raw HTTP calls to `/auth/v1/*` and `/rest/v1/*` |
| Hosting Config | Vercel SPA rewrite | `vercel.json` | Rewrites `/(.*)` to `/index.html` |

### Install & Run Commands
From `package.json`:
```bash
npm install
npm run dev        # Starts Vite dev server on http://localhost:8080
npm run build      # Production build (vite build)
npm run build:dev  # Development-mode build (vite build --mode development)
npm run preview    # Preview production build locally
npm run lint       # Run ESLint across the repo
```

### Folder Structure
| Path | One-Line Description |
|---|---|
| `index.html` | HTML entry point loading `/src/main.tsx` |
| `vite.config.ts` | Vite config (`port: 8080`, `@` alias to `./src`, `lovable-tagger` in dev) |
| `vercel.json` | SPA fallback rewrite to `/index.html` |
| `.env.example` | Empty template for `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` |
| `.agents/rules/frontend-guide.md` | Always-on workspace rule requiring `FRONTEND_GUIDE.md` and `README.md` updates on every code change |
| `supabase/workspace_sessions.sql` | SQL DDL + RLS policies for `public.workspace_sessions` |
| `supabase/delete_user.sql` | SQL `SECURITY DEFINER` RPC `public.delete_user()` deleting from `auth.users` |
| `src/main.tsx` | React root mount wrapped in `HelmetProvider` |
| `src/App.tsx` | Top-level providers (`QueryClientProvider`, `TooltipProvider`, `Toaster`, `Sonner`, `BrowserRouter`) |
| `src/pages/Index.tsx` | Main controller switching between `"landing"` and `"workspace"` views, holding global modals |
| `src/pages/NotFound.tsx` | 404 fallback page |
| `src/hooks/useAuth.ts` | Auth state, Supabase OAuth/email REST calls, localStorage fallback auth, JWT refresh, `deleteAccount` |
| `src/hooks/useWorkspaceStore.ts` | Workspace session CRUD, `sessionStorage`/`localStorage` persistence, Supabase sync polling/debouncing |
| `src/hooks/useTheme.ts` | `"system" \| "light" \| "dark"` theme state persisted to `localStorage` |
| `src/hooks/use-mobile.tsx` | Responsive mobile breakpoint hook |
| `src/services/types.ts` | Shared `ProgressEvent`, `ProgressStatus`, `ProgressError`, and `OnProgressCallback` types |
| `src/services/progress.ts` | `createProgressReporter` collecting real stage timings and counts |
| `src/services/backendProgressMapper.ts` | NDJSON backend stream mapper (`USE_BACKEND_AI_PROXY = false` by default) |
| `src/lib/repoAnalyzer.ts` | GitHub REST + raw file fetching, local `FileList` parsing, setup/tech-debt/graph/language computations |
| `src/config.ts` | Feature flags (`USE_BACKEND_AI_PROXY = false` for future backend own-key proxy routing) |
| `src/lib/aiClient.ts` | AI settings storage, API key test, streaming chat (`openai`/`groq`/`gemini`/local), summary insights |
| `src/lib/workspaceSync.ts` | Supabase REST client for `workspace_sessions` (`fetchRemoteSessions`, `upsertRemoteSessions`, `deleteRemoteSession`) |
| `src/components/FloatingNavbar.tsx` | Landing page header, theme switcher, `Cmd+K` button, profile dropdown, Delete Account dialog |
| `src/components/HeroSection.tsx` | Landing page hero headline and subtitle |
| `src/components/AIConfigContainer.tsx` | GitHub URL input, local folder upload picker, uploaded file modal, `Try:` sample pills, `Analyze` button |
| `src/components/LoadingModal.tsx` | Timed fake-stage progress modal shown during `handleAnalyze` |
| `src/components/WorkflowSection.tsx` | Interactive 4-step static product showcase on the landing page |
| `src/components/AboutSection.tsx` | Static 3-pillar overview and tabbed feature inspector on the landing page |
| `src/components/Footer.tsx` | Landing page footer with section scroll links and static social/email links |
| `src/components/HelpShortcutsModal.tsx` | Modal with Shortcuts, How to Use, and FAQ tabs (opened via `?` key or buttons) |
| `src/components/ThemeSwitcher.tsx` | 3-way animated pill (`System`, `Light`, `Dark`) |
| `src/components/DependencyGraph.tsx` | `ForceGraph2D` canvas viewer with search, zoom controls, hover tooltip, and node action bar |
| `src/components/auth/AuthModal.tsx` | Modal wrapper for `AuthForm` |
| `src/components/auth/AuthForm.tsx` | Login / Sign Up form with Google OAuth, GitHub OAuth, and Email/Password |
| `src/components/workspace/WorkspaceLayout.tsx` | Split workspace shell: top bar, collapsible Recents/Pinned sidebar, resizable Chat + Artifact panes |
| `src/components/workspace/WorkspaceChat.tsx` | Chat thread, `Thought process` toggle, `@` file attach, quick prompts, streaming composer, copy/regenerate |
| `src/components/workspace/ArtifactPane.tsx` | Right-hand 6-tab viewer: `Summary`, `Code Map`, `README`, `Setup`, `Tech Debt`, `Files` |
| `src/components/workspace/CommandPalette.tsx` | `Ctrl+K` / `Cmd+K` palette for artifacts, files, recent sessions, sample repos, theme, settings |
| `src/components/workspace/SettingsModal.tsx` | AI Engine Settings modal (`RepoAI Built-in` vs `External Provider` OpenAI/Gemini/Groq + Test Key) |
| `src/components/workspace/MarkdownRenderer.tsx` | Custom GitHub-flavored Markdown + basic HTML renderer with copyable code blocks |
| `src/components/ChatAgent.tsx` | **Unused** legacy component (not imported anywhere) |
| `src/components/OutputModal.tsx` | **Unused** legacy component (not imported anywhere) |
| `src/components/FloatingActionButton.tsx` | **Unused** legacy component (not imported anywhere) |

---

## PART 1: FEATURE INVENTORY

| Feature & Screen | Status | How It Works (Step by Step) | Data Source (`file` / `function`) | If Not Working / Partly: Why & What Is Missing |
|---|---|---|---|---|
| **Hero & Landing Layout** (`Index` / `landing`) | Working (real) | 1. Renders `FloatingNavbar`, `HeroSection` (with mobile-only `< md` eyebrow pill and ambient glow cleared below the `h-32` top scroll-fade), optional "Open Workspace" pill if `sessions.length > 0`, `AIConfigContainer`, `WorkflowSection`, `AboutSection`, `Footer`. | `src/pages/Index.tsx` (`Index`), `src/components/HeroSection.tsx` | — |
| **"Open Workspace" Resume Pill** (`Index` / `landing`) | Working (real) | 1. Shown above `AIConfigContainer` when `sessions.length > 0 && activeSession`. 2. Click sets `viewMode("workspace")`. | `src/pages/Index.tsx` (`sessions`, `activeSession`), `src/hooks/useWorkspaceStore.ts` | — |
| **GitHub URL Input & Analyze** (`AIConfigContainer` / `landing`) | Verified in browser | 1. User types URL; `validateGitHubUrl` uses `parseGitHubUrl` (trimmed, case-insensitive, allows `.git` and trailing slashes). 2. Pressing `Enter` or clicking `Analyze` calls `onAnalyze("summarize", inputValue, null)` → `analyzeGitHubRepo(input, signal)` → `openRepoSession` → `setViewMode("workspace")`. | GitHub REST API + raw.githubusercontent.com (`src/lib/repoAnalyzer.ts`: `parseGitHubUrl`, `analyzeGitHubRepo`) | Public repos only; unauthenticated GitHub REST limit (60 req/hr/IP). Empty GitHub repo error verified with `xdmjun/wxappUnpacker`. |
| **Try Sample Repo Pills** (`AIConfigContainer` / `landing`) | Verified in browser | 1. Renders `SAMPLE_REPOS` (`facebook/react`, `shadcn-ui/ui`, `tailwindlabs/tailwindcss`). 2. Click clears uploaded files, fills URL, and immediately runs `onAnalyze("summarize", sample.url, null)`. | Hard-coded `SAMPLE_REPOS` (`src/lib/repoAnalyzer.ts`), then GitHub API | Same GitHub API rate-limit applies; large monorepos get truncated at 500 files in `files`. |
| **Local Folder Upload** (`AIConfigContainer` / `landing`) | Verified in browser | 1. Click folder icon triggers hidden `<input type="file" webkitdirectory directory multiple>`. 2. `handleFileChange` sets `isUploading` for a 450ms `setTimeout`, shows `"N files ready"`, enables `Analyze`. 3. Clicking folder thumbnail opens `Uploaded Files` modal listing all files. 4. Clicking `Analyze` calls `analyzeLocalFiles(files)`. | Browser `FileList` / `File.text()` (`src/components/AIConfigContainer.tsx`, `src/lib/repoAnalyzer.ts`: `analyzeLocalFiles`) | Only first 500 files (after filtering `node_modules/` and `.git/`) are in the file tree; all `.env*` files except `.env.example`, `.env.sample`, `.env.template` are blocked from reading; files `>= 100000` bytes or non-matching extensions have no `content` read. |
| **Loading Modal** (`LoadingModal` / global) | Verified (tsc/lint/build) | 1. Delayed 400 ms so fast analyses (< 400 ms) open the workspace directly. 2. Clean single-surface `min(92vw, 380px)` card over `backdrop-blur-[6px]` backdrop showing `"Analysing owner/repo"` (or folder name, middle-truncated), quiet `tabular-nums` elapsed seconds, unboxed ONE rolling status line (`16px` SVG ring spinner + `200 ms` slide or reduced-motion crossfade), and 44 px `Cancel` (`Esc` supported). 3. Failure state freezes elapsed time and shows cause-specific title/reason, live countdown (`x-ratelimit-reset` or `retryAfterS`), collapsible `Details` + `Copy`, `Retry`, and `Close`. 4. Dev-only `?loadingPreview=...` query modes (`running`, `rate-limit`, `network`, `not-found`, `busy`, `empty`) gated by `import.meta.env.DEV`. | `ProgressEvent`, `createProgressReporter` (`src/components/LoadingModal.tsx`, `src/pages/Index.tsx`, `src/lib/repoAnalyzer.ts`) | — |
| **Workflow Showcase** (`WorkflowSection` / `landing`) | Not run | 1. Auto-cycles steps 1–4 every `4000ms` (pauses on hover). 2. Clicking steps/tabs/files switches static preview cards. | Hard-coded `steps`, `SAMPLE_TREE`, and preview copy (`src/components/WorkflowSection.tsx`) | Marketing preview only. |
| **About Section** (`AboutSection` / `landing`) | Not run | 1. Displays 3 static pillars and a 3-tab inspector (`Sources`, `Artifacts`, `AI Engines`). | Hard-coded `pillars` & `INSPECTOR_CONTENT` (`src/components/AboutSection.tsx`) | Static copy. Note: `AboutSection` mentions only OpenAI and Gemini, omitting Groq which is in `SettingsModal`. |
| **Footer** (`Footer` / `landing`) | Not run | 1. `Product` links smooth-scroll to `#hero`, `#workflow`, `#about`. 2. `hello@repoai.dev` is a `mailto:` link; social icons link to `https://github.com`, `https://x.com`, `https://linkedin.com` root domains. | Hard-coded (`src/components/Footer.tsx`) | Placeholder social URLs and email. |
| **Theme Switcher** (`FloatingNavbar`, `WorkspaceLayout`, `CommandPalette`) | Verified in browser | 1. Cycles/selects `"system" \| "light" \| "dark"`. 2. Pre-hydration script in `index.html` applies `.dark` before React loads; `useTheme` listens to `prefers-color-scheme: dark` and saves to `localStorage["repoai-theme"]`. | Browser `matchMedia` + `localStorage` (`index.html`, `src/hooks/useTheme.ts`) | Not synced to Supabase user settings. |
| **User Menu / Profile Dropdown** (`FloatingNavbar` / `landing`) | Verified in browser | 1. Guest state: shows "Guest Session" + `Sign in` button + `Help & Shortcuts`. 2. Signed-in state: shows initials avatar, name, email, `Active` badge, `Help & Shortcuts`, `Log out`, `Delete account`. | `useAuth` (`src/hooks/useAuth.ts`, `src/components/FloatingNavbar.tsx`) | Only appears on the landing page (`FloatingNavbar`), not in the `WorkspaceLayout` header. Signed-in actions (`Log out`, `Delete account`): **Not run** (no test account). |
| **Login & Sign-Up Modal** (`AuthModal`, `AuthForm`) | Verified in browser (UI/Esc/Tab) / Not run (Supabase auth) | 1. Google / GitHub buttons call `startOAuthSignIn(provider)` redirecting to Supabase `/auth/v1/authorize`. 2. Email/Password calls `signInWithEmail` or `signUpWithEmail` against Supabase `/auth/v1/token` or `/auth/v1/signup` (or local `localStorage` fallback if env vars missing). 3. `Forgot password?` opens `"forgot"` mode calling `requestPasswordReset(email)` (`POST /auth/v1/recover` in Supabase mode with `"Check your email"` screen, or immediate `"reset"` mode in local fallback); `#type=recovery` hash opens `AuthModal` in `"reset"` mode calling `updatePassword(newPassword)`. | Supabase Auth REST API or `localStorage` (`src/hooks/useAuth.ts`, `src/components/auth/AuthForm.tsx`, `src/components/auth/AuthModal.tsx`, `src/components/FloatingNavbar.tsx`) | Modal Escape, Tab focus trap, and scroll lock: **Verified in browser**. Live Supabase Sign In / Sign Up / OAuth / `B-24` / `B-06`: **Not run** (no test account). |
| **Help & Shortcuts Modal** (`HelpShortcutsModal` / global) | Not run | 1. Opened by `?` key (outside inputs) or landing navbar dropdown. 2. 3 tabs: `Shortcuts`, `How to Use`, `FAQ` (accordion). | Hard-coded `SHORTCUT_GROUPS`, `WORKFLOW_STEPS`, `FAQ_ITEMS` (`src/components/HelpShortcutsModal.tsx`) | FAQ text says signed-in sessions are stored in `localStorage` (omits mentioning Supabase sync). |
| **Command Palette (`Cmd+K` / `Ctrl+K`)** (`CommandPalette` / global) | Verified in browser | 1. Toggled by `Cmd/Ctrl+K` or header button; Radix `Dialog` handles `Escape`, focus trap, and scroll lock. 2. Filters Artifacts (if `activeRepo`), first 12 files (`Ask AI`), Recent Workspaces, `SAMPLE_REPOS`, Theme options, and `Open AI Engine Settings`. | `sessions`, `activeRepo`, `SAMPLE_REPOS`, `useTheme` (`src/components/workspace/CommandPalette.tsx`) | Only lists first 12 files (`activeRepo.files.slice(0, 12)`), not all 500 indexed files. |
| **Workspace Header** (`WorkspaceLayout` / `workspace`) | Verified in browser | 1. Left: Mobile sidebar toggle, `RepoAI` back button (`onNewAnalysis`), repo badge (`fullName`, `stars`, `language`). 2. Mobile: `Chat \| Artifacts` switcher. 3. Right: `Command ⌘K`, AI Engine pill (`aiSettings.model` + gear icon), `ThemeSwitcher`. | `activeSession.repo`, `getAISettings()` (`src/components/workspace/WorkspaceLayout.tsx`) | Header reads `getAISettings()` on render; updating settings triggers re-render via parent state when modal closes. |
| **Recents & Pinned Sidebar** (`WorkspaceLayout` / `workspace`) | Verified in browser (local) / Not run (Supabase sync) | 1. `New Repository` button returns to landing (`onNewAnalysis`). 2. Filter input appears when `sessions.length > 2`. 3. Collapsible `Pinned` and `Recents` groups. 4. Row `...` menu has `Pin`/`Unpin` and `Delete`. 5. `mergeSessions` preserves in-memory `repo.files` when a remote session matches a local session with file contents. | `useWorkspaceStore` (`localStorage` / `sessionStorage` + Supabase `workspace_sessions`) | Clicking `Delete` does not ask for confirmation. Multi-browser Supabase sync (`B-04`, `B-05`, `B-23`): **Not run** (no test account). |
| **Workspace Chat** (`WorkspaceChat` / `workspace`) | Verified in browser (GitHub) / Partly tested (Local folder) | 1. GitHub repos call `POST {VITE_API_BASE_URL}/api/chat` with `{ sessionId, repoId, commitSha, message, fileContext, history }` (last 8 turns); local folders with in-memory contents prompt for consent (`Allow`/`Cancel`) once per folder and call `POST /api/chat/local` with up to 5 scored non-sensitive text files (`<= 100,000` chars). 2. Streams NDJSON events (`thinking`, `token`, `citation`, `check`, `done`, `error`), handles HTTP 429 `retryAfterS`, and retries once after re-analyzing on `not_indexed`. 3. Renders clickable `filename:start-end` citation buttons (merged/deduped, full path on hover) opening the `Files` tab at those lines; hides model names under answers. 4. Reloaded local folders without in-memory contents show `"Upload the folder again to chat"`. | `streamChatResponse`, `selectLocalFilesForChat`, `isSensitiveLocalFile` (`src/lib/aiClient.ts`), `WorkspaceChat.tsx`, `useWorkspaceStore.ts` | Live local folder upload in Chrome was blocked by browser tool `upload_file` workspace-root restriction; reloaded local folder state and GitHub chat verified in Chrome. |
| **Settings Modal (`"RepoAI AI"` & `"Use your own key (optional)"`)** (`SettingsModal` / global) | Verified in browser (UI notice) / Not run (live key test) | 1. Two modes only: `"RepoAI AI"` (default) and `"Use your own key (optional)"` (`openai`, `gemini`, `groq`), with a notice that the own key is not used for chat yet. 2. No model field in UI; `Save` is disabled until `Test key` succeeds (HTTP 200 with usable chat models, showing `"Key works"`), and resets whenever the key or provider is edited or Settings is reopened. 3. Pressing `Enter` in the key field runs `Test key`; `Test key` and `Delete key` sit under the masked API key input; footer has only `Cancel` and `Save`. 4. `Delete key` opens `"Are you sure you want to delete your key?"` popup, clears `sessionStorage`/`localStorage`, switches to `"RepoAI AI"`, and toasts `"Key deleted"`. 5. Key is cleared only on `Delete key` and `Delete account` (kept on logout). | `getAISettings`, `saveAISettings`, `clearAIKey`, `fetchBestProviderModel`, `testProviderKey` (`src/lib/aiClient.ts`, `src/components/workspace/SettingsModal.tsx`, `src/config.ts`) | Live browser verification with real provider keys not run in this environment. |
| **Artifact Tab: Summary** (`ArtifactPane` / `workspace`) | Verified in browser | 1. Header with `fullName`, `defaultBranch`, `commitShortSha`, `stars`. 2. Overview card: when `insights.summary` exists, hides the outer `"What it is"` header and renders each section's `title` as `<h3>` with `<ul><li>` bullets (`bullets: true`) or `<p>` paragraphs (`bullets: false`) and inline `<code>` for backticked names; otherwise renders `insights.claims` (local folders use file-computed facts only, no README text). No model name, AI label, or file list is shown. 3. 4 metric tiles (`Files`, `Main language`, `Dependencies`, `Tech Debt`). 4. Language bar (`languageBreakdown`). 5. `Repository structure` (`topFolders` + optional AI `folderDescriptions`). 6. `Start here` clickable files. 7. `Main packages` clickable pills showing `usedIn` files. | `repoAnalyzer.ts`, `aiClient.ts` (`generateRepoSummaryInsights`, `buildDeterministicSummary`), `ArtifactPane.tsx` | In local-folder mode without an own key, `folderDescriptions` is `{}` and `claims` are built from file counts, languages, folders, and dependencies. |
| **Artifact Tab: Code Map** (`DependencyGraph` / `workspace`) | Verified in browser | 1. Renders `ForceGraph2D` over `repo.graphData` (up to 30 priority files) with edges from real `parseResolvedImports` links (no guessed folder/sibling links). 2. Shows an on-screen notice when no resolvable local imports are detected. 3. Search bar, Zoom In/Out/Fit, hover tooltip, and bottom action bar (`Explain`, `Audit`, `Chat`, `Open`). | `buildGraphFromFiles`, `parseResolvedImports` (`src/lib/repoAnalyzer.ts`), `src/components/DependencyGraph.tsx` | Edges only cover scanned files (top 10 source files on GitHub repos, up to 500 on local folders). |
| **Artifact Tab: README** (`ArtifactPane` / `workspace`) | Verified in browser | 1. Shows `Repository README` or `Auto-generated` badge. 2. `Preview` (rendered via `MarkdownRenderer` with GitHub relative image/link resolution and `javascript:`/`vbscript:`/`data:` link blocking) vs `Code` (raw text). 3. `Copy` and `Download` (`README.md`). | `repo.artifacts.readme` (`src/lib/repoAnalyzer.ts`, `MarkdownRenderer.tsx`) | Only looks for root-level `readme.md` (case-insensitive); nested READMEs are ignored. |
| **Artifact Tab: Setup** (`ArtifactPane` / `workspace`) | Verified in browser | 1. Builds interactive checklist from `repo.setupInfo` (static site vs runtime prerequisites, git clone/ZIP, optional `git checkout <sha>`, Python `.venv`, install commands, `.env` vars, Docker/Prisma/Alembic/build, run command & port URL, test command, README common problems). 2. Windows / Mac OS toggle for OS-specific commands. 3. Checkbox state persisted in `localStorage["repoai-setup-steps-v1"]`. 4. Full `Dependencies` table at bottom. | `extractSetupInfo` (`src/lib/repoAnalyzer.ts`), `ArtifactPane.tsx` | — |
| **Artifact Tab: Tech Debt** (`ArtifactPane` / `workspace`) | Verified in browser | 1. Severity filter (`all`, `critical`, `warning`, `info`) with counts. 2. Runs deterministic checks (`buildTechDebtItems`), labels content checks with `(in N scanned files)`, and skips unused-dependency checks on partial scans. 3. Resolve toggle button per item (`onToggleTechDebt`) and expandable `Affected files` list opening files in `Files` tab at that line. | `buildTechDebtItems` (`src/lib/repoAnalyzer.ts`), `ArtifactPane.tsx` | On GitHub repos, content-based checks only scan the top 10 fetched source files (`< 80 KB`) + manifests. |
| **Artifact Tab: Files** (`ArtifactPane` / `workspace`) | Verified in browser | 1. Searchable collapsible folder tree (`repo.files`, max 500). 2. Clicking a file calls `fetchGitHubFileContent` (uses cached `file.content` or fetches `raw.githubusercontent.com` with per-segment URI encoding). 3. Displays line numbers, optional line highlight, line-wrap toggle, `Copy`, and `Ask AI` button. | `repo.files`, `fetchGitHubFileContent` (`src/lib/repoAnalyzer.ts`) | Capped at 500 files; binary files render as garbled text. GitHub raw fetch with `#`/`?`/`%`/spaces (`B-20`): **Not run** on GitHub (verified on local folder). |

### Batch 1–3 Fix Verification Status
| Fix ID | Description | Status | Notes |
|---|---|---|---|
| `B-01` | Markdown `javascript:` / `data:` link sanitization | **Verified in browser** | Inert `<span>` rendered; 0 alerts fired on click. |
| `B-02` | External AI error display (no silent local fallback) | **Verified in browser** | Tested with OpenAI + invalid key; inline error shown. |
| `B-03` | Gemini key in `x-goog-api-key` header | **Not run** | Verified by code/build; no Gemini key tested live. |
| `B-04` | Cross-device delete tombstones (`deletedAt`) | **Verified manually by Dipesh (two browsers, test account, local folder sessions)** | Confirmed across two browsers with a test account and local folder sessions. |
| `B-05` | Merge guest sessions on sign-in | **Verified manually by Dipesh (two browsers, test account, local folder sessions)** | Confirmed with a test account and local folder sessions. |
| `B-06` | `POST /auth/v1/logout` on sign-out | **Verified manually by Dipesh (two browsers, test account, local folder sessions)** | Confirmed with a test account. |
| `B-07` | Real parsed imports in Code Map | **Verified in browser** | Tested on `facebook/react` and `tailwindlabs/tailwindcss`. |
| `B-08` | Tech Debt scan scope labels & skip unused-deps | **Verified in browser** | Tested on `facebook/react` and `tailwindlabs/tailwindcss`. |
| `B-09` | Analysis `AbortController` + Cancel button | **Verified in browser** | Tested under Slow 3G + rapid repo switching. |
| `B-10` | Truncation/cap notices & local language breakdown | **Verified in browser** | Tested on `facebook/react` and `tailwindlabs/tailwindcss` (GitHub). |
| `B-11` | Persist Setup checkboxes & keep mobile `ArtifactPane` mounted | **Verified in browser** | Tested at `375x812` across Chat switch and reload. |
| `B-12` | Abort chat stream on repo/session switch | **Verified in browser** | Switched repo mid-stream; stream stopped cleanly. |
| `B-13` | Unified GitHub URL parser & empty repo/folder errors | **Verified in browser** (URL forms, empty folder, `size: 0` tiny repo `xdmjun/wxappUnpacker`) / **Not run** (truly 0-file GitHub repo) | Tested uppercase/spaces/`.git`/trailing-slash URL, empty folder toast, and `xdmjun/wxappUnpacker` (`size: 0`, 1 `README.md` file analyzed cleanly); truly empty GitHub repo (`409`/`404`/0 blobs at `/git/trees`) verified by code, pending a 0-file repo URL. |
| `B-14` | Radix `Dialog` Escape, focus trap, scroll lock | **Verified in browser** | Tested on `CommandPalette` and `AuthModal`. |
| `B-15` | Fix all ESLint errors & hook warnings | **Not run** (in browser) | Verified via `npm run lint` (0 errors). |
| `B-16` | Readable Artifact tabs at 320px/375px + horizontal scroll | **Verified in browser** | Tested at `375x812` and `320x667`; 0 truncated labels. |
| `B-17` | Inline dark-theme pre-hydration script | **Verified in browser** | Hard-reloaded in Dark & Light modes. |
| `B-18` | Tech Debt resolve toggle UI | **Verified in browser** | Toggled `Mark resolved` / `Mark unresolved`. |
| `B-20` | URI-encode raw file paths | **Verified in browser** (local `app/[id]/page.tsx`) / **Not run** (GitHub) | Verified local `app/[id]/page.tsx`; GitHub raw encoding verified by code. |
| `B-21` | `@` file-attach matching for `[id]`, `(group)`, `+`, spaces | **Verified in browser** | Typed `@[id]` and attached `app/[id]/page.tsx`. |
| `B-23` | 15-session limit + Supabase eviction | **Verified manually by Dipesh (two browsers, test account, local folder sessions)** | Confirmed across two browsers with a test account and local folder sessions. |
| `B-24` | Sign In allows <8-char passwords | **Not run** | Needs Supabase test account. |
| `B-25` | Block `.env` / `.env.local` reads on folder upload | **Verified in browser** | `.env` & `.env.local` blocked; `.env.example` read. |

---

## PART 2: ACCOUNTS AND SUPABASE

### Auth Methods (`src/hooks/useAuth.ts`, `src/components/auth/AuthForm.tsx`)
Supabase is accessed via raw `fetch()` calls (no Supabase JS client). Both `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` are read from `import.meta.env`.

| Auth Method | Works? | Exact Flow & Redirect URL | What Is Stored |
|---|---|---|---|
| **Google OAuth** | Works if Supabase env vars & Google provider are configured | 1. `startOAuthSignIn("google")` redirects browser via `window.location.assign` to `${SUPABASE_URL}/auth/v1/authorize?provider=google&redirect_to=${encodeURIComponent(window.location.origin + window.location.pathname)}&apikey=${encodeURIComponent(SUPABASE_ANON_KEY)}`. 2. On return, `useAuth` `useEffect` reads `#access_token=...&refresh_token=...` from `window.location.hash`, saves tokens, calls `GET ${SUPABASE_URL}/auth/v1/user`, stores `AuthUser`, and strips the hash via `window.history.replaceState`. | `localStorage`: `repoai-supabase-access-token`, `repoai-supabase-refresh-token`, `repoai-auth-user` |
| **GitHub OAuth** | Works if Supabase env vars & GitHub provider are configured | Identical to Google OAuth with `provider=github`. Note: This signs into Supabase Auth only; the GitHub provider token is **not** saved or used for GitHub API requests. | `localStorage`: `repoai-supabase-access-token`, `repoai-supabase-refresh-token`, `repoai-auth-user` |
| **Email & Password** | Works (Supabase primary, `localStorage` fallback) | **If `VITE_SUPABASE_URL` & `VITE_SUPABASE_ANON_KEY` exist**: Sign up `POST /auth/v1/signup` with `{ email, password, data: { full_name, first_name, last_name } }`. Sign in `POST /auth/v1/token?grant_type=password` followed by `GET /auth/v1/user`. Forgot password `POST /auth/v1/recover?redirect_to=...` sends reset email; returning with `#access_token=...&type=recovery` opens `"reset"` mode and updates via `PUT /auth/v1/user`.<br>**If env vars are missing**: Falls back to browser-only `localStorage["repoai-auth-accounts"]` using Web Crypto `SHA-256` of `${salt}:${password}`, including immediate in-modal password reset. | Supabase mode: tokens + `repoai-auth-user`. Fallback mode: `repoai-auth-accounts` + `repoai-auth-user`. |

### Supabase Schema, RLS, Storage, Edge Functions
From `supabase/workspace_sessions.sql` and `supabase/delete_user.sql`:
- **Table `public.workspace_sessions`**:
  - `id`: `uuid primary key default gen_random_uuid()`
  - `user_id`: `uuid not null references auth.users(id) on delete cascade`
  - `session_id`: `text not null`
  - `data`: `jsonb not null` (holds trimmed `WorkspaceSession`)
  - `updated_at`: `timestamptz not null default now()`
  - Unique constraint: `unique (user_id, session_id)`
  - Grants: `grant usage on schema public to authenticated; grant select, insert, update, delete on table public.workspace_sessions to authenticated;`
- **Row-Level Security (`public.workspace_sessions`)**:
  - RLS enabled. Four policies for `select`, `insert`, `update`, `delete`, all checking `auth.uid() = user_id` (`using` / `with check`).
- **RPC Function `public.delete_user()`**:
  - `language sql security definer set search_path = public, auth`
  - Executes `delete from auth.users where id = auth.uid();`
  - `revoke all on function public.delete_user() from public; grant execute on function public.delete_user() to authenticated;`
- **Storage Buckets**: None.
- **Edge Functions**: None.
- **User Data Stored**:
  - In `auth.users`: `email`, `user_metadata` (`full_name`, `first_name`, `last_name`, `avatar_url` for OAuth).
  - In `public.workspace_sessions`: `session_id`, `data` (full `WorkspaceSession` including `repo` metadata, up to 150 file entries without `content`, `messages`, `activeArtifact`, `pinned`).
  - **Not** stored in Supabase: `repoai-ai-settings` (API keys/provider) and `repoai-theme` remain strictly in `localStorage`.

### Chat History & Cross-Browser Sync (`src/hooks/useWorkspaceStore.ts`, `src/lib/workspaceSync.ts`, `src/lib/sessionOrder.ts`)
- **What is saved**: Up to `15` `WorkspaceSession` objects, each with immutable `createdAt`, optional `updatedAt` (used only for sync last-write-wins), `pinned`, and `pinnedAt` (set on pin, cleared on unpin), trimmed by `trimSessionForStorage(session)` which slices `repo.files` to `150` items and strips `content: undefined` from every file. When the 15-session limit is reached, `enforceSessionLimit` evicts the oldest unpinned session; if all 15 sessions are pinned, nothing is deleted and a toast instructs the user to unpin one first.
- **Ordering & Migration**: `sortSessions` puts pinned sessions first (by `pinnedAt` descending), then unpinned sessions (by `createdAt` descending), never sorting by `updatedAt`. `migrateSessions` idempotently backfills missing `createdAt`/`pinnedAt` from `session-<ms>` IDs, `repo.analyzedAt`, `messages[0].createdAt`, `updatedAt`, or decreasing timestamps preserving visible order (leaving `{ id, deletedAt }` tombstones untouched).
- **When it is saved**:
  - Locally: `useEffect` on `[user, sessions]` writes immediately to `localStorage["repoai-workspace-sessions-v1-<email>"]` (signed-in) or `sessionStorage["repoai-guest-sessions-v1"]` (guest).
  - Remotely (signed-in only): `useEffect` on `[user, sessions]` debounces `600ms` and calls `upsertRemoteSessions(sessions)` (`POST ${SUPABASE_URL}/rest/v1/workspace_sessions?on_conflict=user_id,session_id` with `Prefer: resolution=merge-duplicates`).
- **How cross-browser sync works**:
  - On mount (when `user` is present), on `window` `focus`, on `document` `visibilitychange` (`visible`), and on custom `repoai-sync-now` event (throttled to once per `5000ms` unless manual):
  - Calls `fetchRemoteSessions()` (`GET /rest/v1/workspace_sessions?select=session_id,data&user_id=eq.<userId>&order=updated_at.desc&limit=50`).
  - Merges remote and local sessions via `mergeSessionLists(remote, local, deletedIds)` using `updatedAt` last-write-wins for matching `id`s (preserving `createdAt` and in-memory `repo.files` contents, without deduplicating by `repo.fullName`), sorts deterministically, caps at 15, and pushes `localOnly` back via `upsertRemoteSessions(localOnly)`.
  - Deleting a session writes a `{ id, deletedAt }` tombstone via `markRemoteSessionDeleted(sessionId)`.

### Log Out vs Delete Account (`src/hooks/useAuth.ts`, `src/components/FloatingNavbar.tsx`)
- **Log out (`signOut`)**:
  1. If `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `repoai-supabase-access-token` are present, calls `POST ${SUPABASE_URL}/auth/v1/logout` with `Authorization: Bearer <token>` and `apikey: <SUPABASE_ANON_KEY>` (ignoring network/server errors in `try/catch`).
  2. In `finally`, removes `repoai-auth-user`, `repoai-supabase-access-token`, and `repoai-supabase-refresh-token` from `localStorage`.
  3. Sets `user` to `null` and dispatches `repoai-auth-changed`.
  4. **Leaves behind**: `repoai-workspace-sessions-v1-<email>`, `repoai-auth-accounts`, `repoai-ai-settings`, `repoai-theme`, and all rows in Supabase `workspace_sessions`.
- **Delete account (`deleteAccount`)**:
  1. Calls `getValidSupabaseToken()`. If `SUPABASE_URL` & `SUPABASE_ANON_KEY` are set and token is missing, throws `"Session expired. Please sign in again to delete your account."`
  2. Calls `POST ${SUPABASE_URL}/rest/v1/rpc/delete_user` with `Authorization: Bearer <token>` and `apikey: <anonKey>`. Deleting from `auth.users` cascades to `public.workspace_sessions`.
  3. Removes the user from `localStorage["repoai-auth-accounts"]` (or deletes the key if empty).
  4. Removes `localStorage["repoai-workspace-sessions-v1-${normalizedEmail}"]`.
  5. Removes `repoai-auth-user`, `repoai-supabase-access-token`, `repoai-supabase-refresh-token`, sets `user` to `null`, dispatches `repoai-auth-changed`.
  6. **Leaves behind**: `repoai-ai-settings`, `repoai-theme`, and `sessionStorage["repoai-guest-sessions-v1"]`.

### Environment Keys
- `.env` contains **only** two public client variables:
  - `VITE_SUPABASE_URL`
  - `VITE_SUPABASE_ANON_KEY`
- Both are bundled into the browser via `import.meta.env`. There are **no** secret keys (no `SUPABASE_SERVICE_ROLE_KEY`, no GitHub PAT, no AI provider keys) in `.env` or on any backend. External AI keys are user-supplied (BYOK) and stored in `localStorage`.

---

## PART 3: ANALYSIS WORKFLOW

### Path A: GitHub Repository (`analyzeGitHubRepo` in `src/lib/repoAnalyzer.ts`)
Triggered from `AIConfigContainer` or `CommandPalette` → `Index.tsx:handleAnalyze(feature, input, null)`.

1. **Backend Stream Request**:
   - `POST {VITE_API_BASE_URL}/api/repos/analyze` with JSON `{ url, ai: !isOwnKeyModeActive() }`.
   - Headers: `Content-Type: application/json`, `Authorization: Bearer <supabase-token>` when signed in, and `x-access-key` (`VITE_DEV_ACCESS_KEY`) only when `import.meta.env.DEV` is `true`.
   - Pre-stream HTTP errors (`400` `bad_url`, `401` `bad_key`, `429` `busy`/`limit` with `retryAfterS`) and mid-stream `error` events map to `AnalysisStageError` / `ProgressError`.
2. **NDJSON Stream & Progress (`createBackendProgressMapper`)**:
   - Reads `response.body.getReader()` line-by-line and maps `stage`, `progress`, `cached`, `done`, and `error` events to `ProgressEvent`s.
3. **`repo` Event & Browser Hydration**:
   - When the `repo` event arrives, `hydrateRepoFromRawFiles` computes `dependencies`, `packageJson`, `setupInfo`, `artifacts.setup`, and `artifacts.summarize` from `repo.rawFiles` in the browser, and `onRepoReady` opens the workspace immediately.
4. **`insights` / `insights_error` Events**:
   - When `insights` arrives later in the same stream, `updateSessionRepo` attaches `repo.insights` to the active session (Summary renders `claims` and `folderDescriptions` without displaying `insights.purpose`).
   - On `insights_error` (or if AI fails), Summary displays `"AI overview unavailable"` with no `"Basic mode"` notice.
5. **On-Demand File Previews (`fetchGitHubFileContent`)**:
   - Checks `repo.files` / `repo.rawFiles` first; otherwise fetches from `raw.githubusercontent.com` at the analyzed `repo.commitSha` (not the branch name).

### Path B: Local Folder Upload (`analyzeLocalFiles` in `src/lib/repoAnalyzer.ts`)
- Filters `FileList` to exclude paths containing `node_modules/` or `.git/`.
- Slices to first **500** files (`allRaw.slice(0, 500)`).
- Reads `file.text()` only if `file.size < 100000`, filename is not `.env`, and either it's one of the 15 setup config paths or matches `/\.(ts|tsx|js|jsx|json|md|css|html|py|go|rs|toml|txt|xml)$/i`.
- Strips `${rootFolder}/` prefix from `webkitRelativePath`.
- Runs the same client-side computations as GitHub repos.

### What the Browser Computes Itself
1. **File Counts & Top Folders (`computeTopFolders`)**: Counts all `blob` files by top-level directory (`(root)` if no `/`), sorts descending, keeps top **8** (`topFolders`), stores remaining count in `extraFolderCount`.
2. **Language Bar (`computeLanguageBreakdown`)**:
   - Ignores lockfiles, `node_modules/`, `.git/`, `dist/`, `build/`, `.min.js`, `.min.css`, `.d.ts`, and `NON_SOURCE_EXTS` (`md`, `json`, `yml`, images, fonts, etc.).
   - Maps 28 source extensions to language names. Uses `Math.max(f.size || 0, 100)` bytes per file.
   - Keeps top **5** languages with `>= 3%` share; groups remaining into `"Other"`.
   - Uses largest-remainder rounding so `share` integers sum to **100**.
3. **Dependencies (`parseManifestDependencies`)**:
   - Parses `package.json` (`dependencies` + `devDependencies`), `requirements.txt`, `pyproject.toml` (`dependencies = [...]`), `go.mod` (lines with `/`), `pom.xml` (`<dependency>` blocks).
4. **Main Packages & Start Here (`computePackagesAndStartHere`)**:
   - Scans `fileContents` (the 10 fetched source files on GitHub, or all readable `<100KB` source files on local) with an import/require regex.
   - Ranks top 8 declared dependencies by `importCount`.
   - Ranks `startHere` (top 5): `README.md` (+100), root manifest (+95), `app/main/index` entry (+90), internal import targets (+50 + 10*refs), other `src/` source (+20).
5. **Tech Debt (`buildTechDebtItems`)**: Runs 9 deterministic checks:
   - Hardcoded secrets (`sk-`, `ghp_`, `AIza`, `AKIA`, `api_key|secret_key|private_key|auth_token|password` literals >=10 chars, ignoring lines with `example|placeholder|your|xxx|dummy|test`).
   - Broken relative/alias imports (`./`, `../`, `@/`).
   - Circular imports (DFS cycle detection on resolved `importGraph`).
   - Unused dependencies (declared in `package.json` `dependencies`, excluding `@types/*` and 7 build tools, not matched in `fileContents`).
   - Missing lockfile (`package.json` present without `package-lock.json`, `pnpm-lock.yaml`, `yarn.lock`, `bun.lockb`).
   - Oversized source files (`size > 100 * 1024`).
   - `TODO`/`FIXME`/`HACK` comments, `debugger`, `console.log(`.
   - Missing automated tests (no `.test.`, `.spec.`, `__tests__`, `tests/`, `src/test/`, `test_*.py`, `*_test.py`, `*_test.go`).
   - `tsconfig.json` `"strict": false`.
6. **Code Map (`buildGraphFromFiles`)**:
   - Takes up to **26** non-`node_modules`/non-`.git` files prioritized by entry names (`App.`, `main.`, `index.`), `src/`, `package.json`.
   - Links `components/`, `pages/`, and `config` nodes to `rootNode`; links other nodes to a sibling in the same directory or `rootNode`. **Does not use actual import edges.**
7. **Setup Steps (`extractSetupInfo`)**:
   - Detects `isStaticSite`, runtimes (`Node.js` from `.nvmrc`/`.node-version`/`engines.node`/`package.json`, `Python` from `.python-version`/`runtime.txt`/`pyproject.toml`/`requirements.txt`, `Go` from `go.mod`, `Java` from `pom.xml`), install commands, env vars (from `.env.example`/`.sample`/`.template` + regex scan of `fileContents`), Docker/Prisma/Alembic/migrate/seed/build, run command & port URL, test command, and README Troubleshooting/FAQ bullets.
8. **README Handling (`generateArtifacts`)**:
   - Uses root `readme.md` verbatim if non-empty; otherwise generates a 5-line Markdown fallback with repo name, `mainLanguage`, and file count.

### Where AI Is Used (`src/lib/aiClient.ts`)
- **"RepoAI Built-in" / "RepoAI Core"**: Not an AI model. `"RepoAI Built-in"` is the settings mode (`provider: "built-in"`) and `"RepoAI Core"` is its display label (`model: "RepoAI Core"`). When active (or when an external provider fails), it runs 100% deterministic local JS functions: `buildDeterministicSummary` for Summary claims and `generateSmartLocalResponse` for Chat.
- **External Providers (BYOK)**:
  - **OpenAI**: `POST https://api.openai.com/v1/chat/completions` with `model: "gpt-4o-mini"` (`Authorization: Bearer <key>`).
  - **Groq**: `POST https://api.groq.com/openai/v1/chat/completions` with `model: "llama-3.3-70b-versatile"` (`Authorization: Bearer <key>`).
  - **Google Gemini**: `POST https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=<key>`.
- **Summary AI Prompt (`generateRepoSummaryInsights`)**:
  - Sends repo `fullName`, `description`, `mainLanguage`, `topFolders`, `startHere`, first 15 `dependencies`, first 40 `files` paths, and first `3000` chars of `readme`.
  - Requests JSON `{ claims: [{ text, evidence }], folderDescriptions: { folderName: description } }`.
  - Validates every `claim.evidence` against `fileSet.has(c.evidence.trim())`. On any error or empty result, silently falls back to `buildDeterministicSummary(repo)`.

### Scale, Limits & GitHub Token Use
- **Largest repo tested / time taken**: Unclear / not recorded in the codebase.
- **Hardcoded limits**: `files` capped at `500` blobs; GitHub content fetch capped at `10` source files (`< 80 KB`) + `15` manifests + `README.md`; local folder content read capped at `500` files (`< 100 KB`); Supabase storage trimmed to `150` files (content stripped) and `15` sessions.
- **GitHub token use**: None. All GitHub requests are unauthenticated (subject to GitHub's 60 requests/hour per IP REST limit; 3 REST calls per repo analysis).

---

## PART 4: CHAT

- **Message Construction & Endpoints (`WorkspaceChat.tsx`, `aiClient.ts`)**:
  - `sendMessage(text, fileCtx)` checks local-folder reload guards, then `executeSendMessage` creates a `user` message and an empty `assistant` message and iterates `streamChatResponse(trimmed, targetRepo, { sessionId, fileContext, history, signal })`.
  - **Server Chat (always used, even when an own key is saved)**:
    - **GitHub repos**: `POST {VITE_API_BASE_URL}/api/chat` with `{ sessionId, repoId: repo.fullName, commitSha, message, fileContext?, history }` (last 8 non-empty turns, each `<= 4000` chars).
    - **Local folders**: `POST {VITE_API_BASE_URL}/api/chat/local` with `{ sessionId, message, files: [{ path, content }], fileContext?, history }`. Chooses up to 5 eligible text files (`<= 100,000` chars): attached file first, then files scored by question words in path and content, then README and entry files. Never sends `.env*` (except `.env.example`/`.env.sample`/`.env.template`), `*.pem`, `*.key`, binary files, or files matching private-key/API-key patterns.
    - **Headers**: Same as `/api/repos/analyze` (`Content-Type: application/json`, `Authorization: Bearer <token>` when signed in, and `x-access-key` only when `import.meta.env.DEV` is true).
  - **Streaming & Error Handling**: Reads NDJSON events keyed by `type` (`thinking`, `token`, `citation`, `check`, `done`, `error`). Handles HTTP `429` `retryAfterS` and `401` `bad_key`. On `error` with `code: "not_indexed"` (GitHub only), re-runs `analyzeGitHubRepo` once, updates the session repo, and retries once.
- **Local Folder Reload Guard & Summary (`WorkspaceChat.tsx`, `Index.tsx`, `aiClient.ts`)**:
  - After a local folder is uploaded, `POST {VITE_API_BASE_URL}/api/summary/local` runs automatically once per folder with `{ name, paths, files }` (up to 5,000 paths and up to 12 non-secret files, each up to 100,000 chars) to generate the structured summary and `generatedReadme` (if no README exists). Chat sends selected files without a consent prompt.
  - After a reload, if local `repo.files` have no in-memory `content`, shows `"Upload the folder again to chat"` and disables the composer and quick prompts.
- **Thought Process Panel**: Displays real `thinking` events streamed from the backend (no fixed template steps).
- **`@` Attach**: Typing `@` matches `repo.files` by case-insensitive substring (`slice(0, 6)`). Selecting sets `contextFile` chip (single file only).
- **Suggested Questions (`QUICK_PROMPTS`)**: 4 buttons shown when `messages.length <= 2`: `Explain architecture`, `Find issues & tech debt`, `Show key dependencies`, `Suggest code improvements`.
- **History Saving**: Every `onAddMessage` / `onUpdateMessage` updates `sessions` in `useWorkspaceStore`, triggering `localStorage`/`sessionStorage` write and `600ms` debounced Supabase upsert (with `repo.files` contents stripped).
- **Regenerate & Copy**: Hovering an assistant message shows `Copy` (copies raw Markdown) and `Regenerate` (for `idx > 0`; finds previous user message and calls `sendMessage` with prior history). No model name is shown under answers.
- **Citations**: `citation` events are merged/deduplicated per file for overlapping ranges and rendered as `filename:start-end` chips (full `path` in `title` on hover). Clicking a citation switches to the `Files` tab, opens the file, scrolls to `startLine`, and highlights `startLine`–`endLine`.

---

## PART 5: DATA TYPES

All types below are copied directly from `src/lib/repoAnalyzer.ts`, `src/hooks/useWorkspaceStore.ts`, `src/hooks/useAuth.ts`, `src/lib/aiClient.ts`, and `src/hooks/useTheme.ts`.

### `AnalyzedRepo` & Subtypes (`src/lib/repoAnalyzer.ts`)
```ts
export interface RepoFile {
  path: string;
  name: string;
  size: number;
  type: "blob" | "tree";
  language?: string;
  content?: string;
}

export interface GraphNode {
  id: string;
  group: number;
  val: number;
  type: string;
}

export interface GraphLink {
  source: string;
  target: string;
}

export interface GraphData {
  nodes: GraphNode[];
  links: GraphLink[];
}

export interface TechDebtAffectedFile {
  path: string;
  size?: number;
  line?: number;
  detail?: string;
}

export interface TechDebtItem {
  id: string;
  severity: "critical" | "warning" | "info";
  title: string;
  description: string;
  file?: string;
  affectedFiles?: TechDebtAffectedFile[];
  resolved?: boolean;
}

export interface RepoDependency {
  name: string;
  version?: string;
  source: string;
}

export interface RuntimeRequirement {
  name: string;
  version?: string;
  packageManager?: string;
  downloadUrl?: string;
  checkCommand?: string;
  source: string;
  verified: boolean;
}

export interface EnvVarDetail {
  name: string;
  meaning: string;
  source: string;
}

export interface SetupOtherNeed {
  kind: "docker" | "database" | "migration" | "seed" | "build";
  title: string;
  description: string;
  command?: string;
  windowsCommand?: string;
  macCommand?: string;
  expectedResult: string;
  source: string;
  verified: boolean;
}

export interface CommonProblemItem {
  issue: string;
  solution: string;
  source: string;
}

export interface RepoSetupInfo {
  isStaticSite: boolean;
  runtimes: RuntimeRequirement[];
  installCommands: string[];
  installSource?: string;
  installVerified: boolean;
  envTemplateFile?: string;
  envVarDetails: EnvVarDetail[];
  otherNeeds: SetupOtherNeed[];
  runCommand?: string;
  runSource?: string;
  runVerified: boolean;
  runPortUrl?: string;
  runPortSource?: string;
  testCommand?: string;
  testSource?: string;
  testVerified: boolean;
  commonProblems: CommonProblemItem[];
}

export interface LanguageShare {
  language: string;
  share: number;
  bytes: number;
  files: number;
}

export interface FolderSummary {
  name: string;
  fileCount: number;
}

export interface StartHereItem {
  path: string;
  reason: string;
}

export interface MainPackageItem {
  name: string;
  importCount: number;
  usedIn: string[];
  manifest: string;
}

export interface AnalyzedRepo {
  id: string;
  name: string;
  fullName: string;
  owner: string;
  source: "github" | "local";
  url?: string;
  description: string;
  stars?: number;
  forks?: number;
  language: string;
  mainLanguage: string;
  license?: string;
  defaultBranch?: string;
  commitSha?: string;
  commitShortSha?: string;
  hasReadme: boolean;
  totalFiles: number;
  languages: Record<string, number>;
  languageBreakdown: LanguageShare[];
  dependencies: RepoDependency[];
  topFolders: FolderSummary[];
  extraFolderCount: number;
  startHere: StartHereItem[];
  mainPackages: MainPackageItem[];
  files: RepoFile[];
  graphData: GraphData;
  artifacts: {
    summarize: string;
    readme: string;
    setup: string;
    techdebt: string;
  };
  techDebtItems: TechDebtItem[];
  techDebtChecks?: string[];
  packageJson?: Record<string, unknown>;
  setupInfo?: RepoSetupInfo;
  analyzedAt: string;
}
```
JSON example:
```json
{
  "id": "facebook/react",
  "name": "react",
  "fullName": "facebook/react",
  "owner": "facebook",
  "source": "github",
  "url": "https://github.com/facebook/react",
  "description": "The library for web and native user interfaces.",
  "stars": 230000,
  "forks": 47000,
  "language": "JavaScript",
  "mainLanguage": "JavaScript",
  "license": "MIT",
  "defaultBranch": "main",
  "commitSha": "abc1234567890",
  "commitShortSha": "abc1234",
  "hasReadme": true,
  "totalFiles": 1850,
  "languages": { "JavaScript": 1400, "TypeScript": 200 },
  "languageBreakdown": [{ "language": "JavaScript", "share": 88, "bytes": 500000, "files": 1400 }],
  "dependencies": [{ "name": "loose-envify", "version": "^1.1.0", "source": "package.json" }],
  "topFolders": [{ "name": "packages", "fileCount": 1600 }],
  "extraFolderCount": 4,
  "startHere": [{ "path": "README.md", "reason": "Project documentation and overview" }],
  "mainPackages": [{ "name": "loose-envify", "importCount": 1, "usedIn": ["src/index.js"], "manifest": "package.json" }],
  "files": [{ "path": "package.json", "name": "package.json", "size": 2140, "type": "blob", "language": "Config" }],
  "graphData": { "nodes": [{ "id": "package.json", "group": 1, "val": 10, "type": "config" }], "links": [] },
  "artifacts": { "summarize": "...", "readme": "# React", "setup": "# Setup", "techdebt": "No technical debt issues detected." },
  "techDebtItems": [{ "id": "td-todos", "severity": "info", "title": "1 TODO / Debug Leftover", "description": "Found in src/index.js:12 (TODO comment).", "file": "src/index.js", "affectedFiles": [{ "path": "src/index.js", "line": 12, "detail": "TODO comment" }] }],
  "techDebtChecks": ["Secret-looking strings"],
  "setupInfo": { "isStaticSite": false, "runtimes": [{ "name": "Node.js", "packageManager": "yarn", "source": "from package.json", "verified": true }], "installCommands": ["yarn install"], "installVerified": true, "envVarDetails": [], "otherNeeds": [], "runVerified": false, "testVerified": false, "commonProblems": [] },
  "analyzedAt": "2026-12-19T09:00:00.000Z"
}
```

### Workspace Types (`src/hooks/useWorkspaceStore.ts`)
```ts
export interface ChatCitation {
  path: string;
  startLine: number;
  endLine: number;
}

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  context?: string;
  thinkingSteps?: string[];
  citations?: ChatCitation[];
  model?: string;
  unverifiedNames?: string[];
  removedSentences?: number;
  progressSteps?: ProgressEvent[];
  durationMs?: number;
  createdAt: string;
}

export type ArtifactTabId = "summarize" | "visualize" | "readme" | "setup" | "techdebt" | "files";

export interface WorkspaceSession {
  id: string;
  repo: AnalyzedRepo;
  messages: ChatMessage[];
  activeArtifact: ArtifactTabId;
  pinned?: boolean;
}
```
JSON example:
```json
{
  "id": "session-1766130000000-1",
  "repo": { "id": "facebook/react", "name": "react", "fullName": "facebook/react", "owner": "facebook", "source": "github", "description": "", "language": "JavaScript", "mainLanguage": "JavaScript", "hasReadme": true, "totalFiles": 500, "languages": {}, "languageBreakdown": [], "dependencies": [], "topFolders": [], "extraFolderCount": 0, "startHere": [], "mainPackages": [], "files": [], "graphData": { "nodes": [], "links": [] }, "artifacts": { "summarize": "", "readme": "", "setup": "", "techdebt": "" }, "techDebtItems": [], "analyzedAt": "2026-12-19T09:00:00.000Z" },
  "messages": [
    { "id": "welcome-1", "role": "assistant", "thinkingSteps": ["Indexed 500 files"], "content": "Indexed facebook/react.", "createdAt": "2026-12-19T09:00:00.000Z" }
  ],
  "activeArtifact": "summarize",
  "pinned": false
}
```

### Auth Types (`src/hooks/useAuth.ts`)
```ts
export interface AuthUser {
  name: string;
  email: string;
  provider?: "email" | "google" | "github";
  avatarUrl?: string;
}

interface StoredAccount {
  firstName: string;
  lastName: string;
  name: string;
  email: string;
  salt: string;
  passwordHash: string;
  createdAt: string;
}

export interface SignUpResult {
  user?: AuthUser;
  confirmationRequired?: boolean;
  email?: string;
}

export interface PasswordResetResult {
  email: string;
  emailSent?: boolean;
  localResetReady?: boolean;
}
```
JSON examples:
```json
{ "name": "Jane Doe", "email": "jane@example.com", "provider": "google", "avatarUrl": "https://..." }
```
```json
{ "firstName": "Jane", "lastName": "Doe", "name": "Jane Doe", "email": "jane@example.com", "salt": "a1b2...", "passwordHash": "9f8e...", "createdAt": "2026-12-19T09:00:00.000Z" }
```

### Progress Event Types (`src/services/types.ts`)
```ts
export type ProgressStatus = "waiting" | "running" | "done" | "failed" | "skipped";

export interface ProgressError {
  reason: string;
  whatToDo: string;
}

export interface ProgressEvent {
  stage: string;
  status: ProgressStatus;
  label: string;
  detail?: string;
  done?: number;
  total?: number;
  startedAt?: number;
  endedAt?: number;
  error?: ProgressError;
}

export type OnProgressCallback = (event: ProgressEvent) => void;
```

### AI & Theme Types (`src/lib/aiClient.ts`, `src/hooks/useTheme.ts`)
```ts
export type ExternalAIProvider = "openai" | "gemini" | "groq";
export type AIProvider = "repoai" | ExternalAIProvider;

export interface AISettings {
  provider: AIProvider;
  apiKey: string;
  model: string;
  rememberOnDevice?: boolean;
}

export type StreamEvent =
  | { type: "thinking"; content: string }
  | { type: "token"; content: string }
  | { type: "citation"; path: string; startLine: number; endLine: number }
  | { type: "check"; unverifiedNames?: string[]; removedSentences?: number }
  | { type: "done"; model?: string; tokens?: number }
  | { type: "error"; code?: string; message?: string };

export interface VerifiedClaim {
  text: string;
  evidence: string;
}

export interface RepoSummarySection {
  title: string;
  bullets: boolean;
  items: string[];
}

export interface RepoSummaryInsights {
  claims: VerifiedClaim[];
  summary?: RepoSummarySection[];
  folderDescriptions: Record<string, string>;
  modelLabel: string;
}

export type Theme = "system" | "light" | "dark";
export type ResolvedTheme = "light" | "dark";
```
JSON examples:
```json
{ "provider": "built-in", "apiKey": "", "model": "RepoAI Core" }
```
```json
{ "claims": [{ "text": "Modular React app.", "evidence": "README.md" }], "folderDescriptions": { "src": "Application source" }, "modelLabel": "RepoAI Built-in" }
```

---

## PART 6: STATE AND STORAGE

| Storage Mechanism | Key / Table | Contents | Lifetime | What Clears It |
|---|---|---|---|---|
| React State (`Index.tsx`) | `viewMode`, `isLoading`, `cmdOpen`, `helpOpen`, `settingsOpen`, `externalPrompt` | Current screen & modal state | Current page load | Refresh / navigation |
| React State (`useWorkspaceStore.ts`) | `sessions`, `activeSessionId` | Active & recent `WorkspaceSession[]` | Current page load (rehydrated from storage) | `deleteSession`, auth switch |
| React State (`ArtifactPane.tsx`) | `insights`, `selectedFile`, `filePreview`, `checkedSetupSteps`, `setupOs` | Summary insights, file preview, setup checkboxes | Until `repo` changes or page reloads | Switching repo / refresh |
| `localStorage` | `repoai-theme` | `"system" \| "light" \| "dark"` | Persistent | User/browser clear |
| `sessionStorage` / `localStorage` | `repoai-ai-settings` | `AISettings` JSON (includes BYOK API key and auto-selected model) | Session-only in `sessionStorage` by default; `localStorage` if `"Remember on this device"` is checked | `Delete key`, `deleteAccount()`, or browser clear (kept on `signOut()`) |
| `localStorage` | `repoai-auth-user` | `AuthUser` JSON | Persistent | `signOut()` or `deleteAccount()` |
| `localStorage` | `repoai-supabase-access-token`, `repoai-supabase-refresh-token` | Supabase JWT & refresh token | Persistent | `signOut()` or `deleteAccount()` |
| `localStorage` | `repoai-auth-accounts` | Fallback local accounts (`salt` + `SHA-256` hash) | Persistent | `deleteAccount()` (removes current user) |
| `localStorage` | `repoai-workspace-sessions-v1-<email>` | Up to 15 trimmed `WorkspaceSession`s | Persistent | `deleteSession()` / `deleteAccount()` |
| `sessionStorage` | `repoai-guest-sessions-v1` | Up to 15 trimmed `WorkspaceSession`s (guest only) | Browser tab session | Closing tab or `deleteSession()` |
| Supabase Postgres | `public.workspace_sessions` | Up to 15 trimmed `WorkspaceSession`s per `user_id` | Persistent | `deleteRemoteSession()` or `delete_user()` cascade |

---

## PART 7: KNOWN PROBLEMS

1. **Partial-Scan Code Map (`buildGraphFromFiles`)**: `buildGraphFromFiles` (`src/lib/repoAnalyzer.ts#L992-L1048`) uses real `parseResolvedImports` edges, but is limited to the top 30 priority nodes and only has import edges for scanned files (top 10 source files on GitHub repos, up to 500 on local folders).
2. **Own-Key Chat Not Wired**: Own-key mode in Settings applies to overview insights only; chat always routes through `/api/chat` or `/api/chat/local`.
3. **CSP `VITE_API_BASE_URL`**: `vercel.json` sets a static `Content-Security-Policy` `connect-src` allowing Supabase, GitHub, OpenAI, Groq, Gemini, `https://repoai-v2.vercel.app`, and `localhost`.
5. **Tech Debt & File Limits**: GitHub repos only fetch 10 source files (`<80 KB`) and 500 tree entries; `toggleTechDebtResolved` is wired in `useWorkspaceStore` and `WorkspaceLayout` but `ArtifactPane` renders no checkbox to toggle `resolved`.
6. **Security / Privacy Risks**:
   - Own-key BYOK API keys are stored in `sessionStorage` by default (or `localStorage` if `"Remember on this device"` is checked) and sent directly from the browser in request headers (`Authorization` or `x-goog-api-key`) when `USE_BACKEND_AI_PROXY` is `false`.
   - Fallback local auth (`SHA-256` in `localStorage`) is client-side only.
   - `signOut()` does not revoke the Supabase session on `/auth/v1/logout`.
7. **Unused / Half-Built Code**:
   - `src/components/ChatAgent.tsx`, `OutputModal.tsx`, `FloatingActionButton.tsx` are unused.
   - `react-force-graph-3d`, `three`, `three-spritetext`, `recharts`, and `@tanstack/react-query` (except `QueryClientProvider` wrapper) are unused.
   - `validateGitHubUrl` in `AIConfigContainer.tsx` rejects `.git` URLs, while `parseGitHubUrl` in `repoAnalyzer.ts` accepts them.
   - `setupSteps` checkboxes (`checkedSetupSteps`) are not persisted.

---

## PART 8: BACKEND HAND-OFF

| Data / Capability | What Frontend Does Now | Move to Backend? | Endpoint & Response Fields UI Needs | Streaming / Progress Events |
|---|---|---|---|---|
| **GitHub Repo Indexing & File Tree** | Connected to `POST {VITE_API_BASE_URL}/api/repos/analyze` NDJSON stream in `repoAnalyzer.ts`; hydrates `dependencies`, `packageJson`, `setupInfo`, `artifacts.setup`, and `artifacts.summarize` from `rawFiles` | **Done** | `POST /api/repos/analyze` `{ url, ai: !isOwnKeyModeActive() }` → NDJSON stream (`stage`, `progress`, `cached`, `repo`, `insights`, `insights_error`, `done`, `error`) + HTTP 429 `{ error: "busy" \| "limit", retryAfterS }` | Mapped by `createBackendProgressMapper` (`src/services/backendProgressMapper.ts`) to `ProgressEvent` (`resolving_commit`, `fetching_tree`, `downloading_archive`, `parsing_imports`, `building_graph`, `describing_files`, `writing_overview`) |
| **Local Folder Analysis** | Browser `FileList` + `File.text()` in `analyzeLocalFiles` | **Optional** (keep local privacy, or send parsed manifest/ASTs) | If backend-assisted: `POST /api/repos/analyze-local` `{ files: [{ path, content }] }` → `AnalyzedRepo` | Same progress stream if offloaded |
| **File Content Fetch** | `fetchGitHubFileContent` hits `raw.githubusercontent.com` directly | **Yes** (for private repos & caching) | `GET /api/repos/:repoId/file?path=...` → `{ path, content, size, language }` | None |
| **AI Summary Insights** | `generateRepoSummaryInsights` calls OpenAI/Groq/Gemini from browser or `buildDeterministicSummary` | **Yes** | `POST /api/repos/:repoId/summary` → `{ claims: VerifiedClaim[], folderDescriptions: Record<string, string>, modelLabel: string }` | Optional SSE |
| **AI Chat & `@file` Context** | Connected to `POST /api/chat` (GitHub) and `POST /api/chat/local` (local folders) in `aiClient.ts` & `WorkspaceChat.tsx` | **Done** | `POST /api/chat` `{ sessionId, repoId, commitSha, message, fileContext?, history }` and `POST /api/chat/local` `{ sessionId, message, files, fileContext?, history }` | NDJSON events keyed by `type`: `thinking`, `token`, `citation`, `check`, `done`, `error` |
| **AI Provider Keys / Built-in Engine** | User enters OpenAI/Gemini/Groq key in `localStorage` | **Yes** (for built-in `"RepoAI Core"` LLM; keep optional BYOK if desired) | Server-held provider keys for `"built-in"` mode; optional encrypted BYOK vault | None |
| **Auth & Account Deletion** | Raw `fetch` to Supabase `/auth/v1/*` and `/rest/v1/rpc/delete_user` | **Keep Supabase** (or proxy via backend) | Existing Supabase Auth + `POST /rest/v1/rpc/delete_user` | None |
| **Workspace Session Sync** | `workspaceSync.ts` upserts/fetches `public.workspace_sessions` (capped at 15 sessions, 150 files) | **Keep Supabase or move to API** | `GET /api/sessions`, `PUT /api/sessions/:id`, `DELETE /api/sessions/:id` → `WorkspaceSession[]` | None |
