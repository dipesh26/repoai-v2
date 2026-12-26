import { AnalyzedRepo } from "./repoAnalyzer";
import { USE_BACKEND_AI_PROXY } from "@/config";

export type ExternalAIProvider = "openai" | "gemini" | "groq";
export type AIProvider = "repoai" | ExternalAIProvider;

export const PROVIDER_DEFAULT_MODELS: Record<ExternalAIProvider, string> = {
  openai: "gpt-4o-mini",
  groq: "llama-3.3-70b-versatile",
  gemini: "gemini-2.0-flash",
};

export interface AISettings {
  provider: AIProvider;
  apiKey: string;
  model: string;
  rememberOnDevice?: boolean;
}

export const AI_SETTINGS_KEY = "repoai-ai-settings";
export const AI_SETTINGS_EVENT = "repoai-ai-settings-changed";

const DEFAULT_SETTINGS: AISettings = {
  provider: "repoai",
  apiKey: "",
  model: "RepoAI AI",
  rememberOnDevice: false,
};

function normalizeProvider(raw: unknown): AIProvider {
  if (raw === "openai" || raw === "gemini" || raw === "groq") return raw;
  return "repoai";
}

function sanitizeErrorText(text: string, apiKey?: string): string {
  let clean = text || "Request failed";
  if (apiKey && apiKey.trim().length > 4) {
    clean = clean.split(apiKey.trim()).join("[REDACTED]");
  }
  return clean.replace(/\b(sk-[A-Za-z0-9_-]{8,}|gsk_[A-Za-z0-9_-]{8,}|AIza[A-Za-z0-9_-]{8,})\b/g, "[REDACTED]");
}

export function getAISettings(): AISettings {
  if (typeof window === "undefined") return { ...DEFAULT_SETTINGS };
  try {
    const sessionRaw = sessionStorage.getItem(AI_SETTINGS_KEY);
    if (sessionRaw) {
      const parsed = JSON.parse(sessionRaw) as Partial<AISettings> & { provider?: unknown };
      const provider = normalizeProvider(parsed.provider);
      return {
        provider,
        apiKey: typeof parsed.apiKey === "string" ? parsed.apiKey : "",
        model:
          typeof parsed.model === "string" && parsed.model.trim()
            ? parsed.model.trim()
            : provider === "repoai"
            ? "RepoAI AI"
            : PROVIDER_DEFAULT_MODELS[provider],
        rememberOnDevice: false,
      };
    }

    const localRaw = localStorage.getItem(AI_SETTINGS_KEY);
    if (localRaw) {
      const parsed = JSON.parse(localRaw) as Partial<AISettings> & { provider?: unknown };
      const provider = normalizeProvider(parsed.provider);
      return {
        provider,
        apiKey: typeof parsed.apiKey === "string" ? parsed.apiKey : "",
        model:
          typeof parsed.model === "string" && parsed.model.trim()
            ? parsed.model.trim()
            : provider === "repoai"
            ? "RepoAI AI"
            : PROVIDER_DEFAULT_MODELS[provider],
        rememberOnDevice: true,
      };
    }
  } catch {
    // ignore
  }
  return { ...DEFAULT_SETTINGS };
}

export function saveAISettings(settings: AISettings) {
  if (typeof window === "undefined") return;
  const provider = normalizeProvider(settings.provider);
  const remember = Boolean(settings.rememberOnDevice);
  const payload: AISettings = {
    provider,
    apiKey: provider === "repoai" ? "" : settings.apiKey.trim(),
    model:
      provider === "repoai"
        ? "RepoAI AI"
        : settings.model.trim() || PROVIDER_DEFAULT_MODELS[provider],
    rememberOnDevice: remember,
  };

  if (payload.provider === "repoai" || !payload.apiKey) {
    sessionStorage.removeItem(AI_SETTINGS_KEY);
    localStorage.removeItem(AI_SETTINGS_KEY);
  } else if (remember) {
    localStorage.setItem(AI_SETTINGS_KEY, JSON.stringify(payload));
    sessionStorage.removeItem(AI_SETTINGS_KEY);
  } else {
    sessionStorage.setItem(AI_SETTINGS_KEY, JSON.stringify(payload));
    localStorage.removeItem(AI_SETTINGS_KEY);
  }

  window.dispatchEvent(new Event(AI_SETTINGS_EVENT));
}

export function clearAIKey() {
  if (typeof window === "undefined") return;
  sessionStorage.removeItem(AI_SETTINGS_KEY);
  localStorage.removeItem(AI_SETTINGS_KEY);
  window.dispatchEvent(new Event(AI_SETTINGS_EVENT));
}

export function isOwnKeyModeActive(): boolean {
  const s = getAISettings();
  return s.provider !== "repoai" && s.apiKey.trim().length > 0;
}

export function getAnalyzeRequestOptions(): { ai: boolean } {
  return { ai: !isOwnKeyModeActive() };
}

export function getApiBaseUrl(): string | undefined {
  const raw = (import.meta.env.VITE_API_BASE_URL as string | undefined)?.trim();
  return raw ? raw.replace(/\/+$/, "") : undefined;
}

export function getBackendOwnKeyHeaders(settings: AISettings = getAISettings()): Record<string, string> {
  if (settings.provider === "repoai" || !settings.apiKey.trim()) return {};
  return {
    "x-user-ai-provider": settings.provider,
    "x-user-ai-key": settings.apiKey.trim(),
    "x-user-ai-model": settings.model.trim() || PROVIDER_DEFAULT_MODELS[settings.provider],
  };
}

const IGNORED_MODEL_PATTERNS = [
  "embedding",
  "embed",
  "whisper",
  "tts",
  "audio",
  "dall-e",
  "image",
  "imagen",
  "moderation",
  "tuned",
  "aqa",
  "veo",
  "music",
  "sora",
  "realtime",
  "transcribe",
  "search",
  "similarity",
];

function isIgnoredModel(id: string): boolean {
  const lower = id.toLowerCase();
  return IGNORED_MODEL_PATTERNS.some((p) => lower.includes(p));
}

export function selectBestChatModel(
  provider: ExternalAIProvider,
  rawModels: Array<{ id: string; supportedGenerationMethods?: string[] }>
): string {
  const fallback = PROVIDER_DEFAULT_MODELS[provider];
  const candidates = rawModels
    .filter((m) => {
      if (!m?.id || isIgnoredModel(m.id)) return false;
      if (provider === "gemini" && Array.isArray(m.supportedGenerationMethods)) {
        return m.supportedGenerationMethods.includes("generateContent");
      }
      return true;
    })
    .map((m) => m.id.replace(/^models\//, ""));

  if (candidates.length === 0) return fallback;

  const sortNewestFirst = (list: string[]) =>
    [...list].sort((a, b) => b.localeCompare(a, undefined, { numeric: true }));

  if (provider === "openai") {
    const chatCandidates = candidates.filter((id) => /^gpt-/i.test(id));
    const miniTier = sortNewestFirst(chatCandidates.filter((id) => /mini/i.test(id)));
    if (miniTier.length > 0) return miniTier[0];
    const generalChat = sortNewestFirst(chatCandidates.filter((id) => /^gpt-4|^gpt-5/i.test(id)));
    if (generalChat.length > 0) return generalChat[0];
  }

  if (provider === "groq") {
    const seventyB = sortNewestFirst(
      candidates.filter((id) => /70b/i.test(id) && /(versatile|instruct)/i.test(id))
    );
    if (seventyB.length > 0) return seventyB[0];
    const anySeventyB = sortNewestFirst(candidates.filter((id) => /70b/i.test(id)));
    if (anySeventyB.length > 0) return anySeventyB[0];
    const llamaChat = sortNewestFirst(candidates.filter((id) => /llama/i.test(id)));
    if (llamaChat.length > 0) return llamaChat[0];
  }

  if (provider === "gemini") {
    const flash = sortNewestFirst(
      candidates.filter((id) => /^gemini-/i.test(id) && /flash/i.test(id) && !/8b/i.test(id))
    );
    if (flash.length > 0) return flash[0];
    const anyGemini = sortNewestFirst(candidates.filter((id) => /^gemini-/i.test(id)));
    if (anyGemini.length > 0) return anyGemini[0];
  }

  return fallback;
}

function formatProviderError(status: number, detail: string, apiKey?: string): string {
  const clean = sanitizeErrorText(detail, apiKey);
  const lower = clean.toLowerCase();
  const isInvalidKey =
    status === 401 ||
    (status === 400 &&
      (lower.includes("api key") ||
        lower.includes("invalid key") ||
        lower.includes("invalid_api_key") ||
        lower.includes("incorrect api key")));

  if (isInvalidKey) {
    return "Invalid API key. Please pass a valid API key.";
  }
  if (status === 429) {
    return "Rate limit reached. Try again in a minute.";
  }
  return clean;
}

export async function fetchBestProviderModel(
  provider: ExternalAIProvider,
  apiKey: string
): Promise<{ ok: boolean; model: string; message: string }> {
  const key = apiKey.trim();
  const fallback = PROVIDER_DEFAULT_MODELS[provider];
  if (!key) {
    return { ok: false, model: fallback, message: "Invalid API key. Please pass a valid API key." };
  }

  try {
    let res: Response;
    if (provider === "openai") {
      res = await fetch("https://api.openai.com/v1/models", {
        headers: { Authorization: `Bearer ${key}` },
      });
    } else if (provider === "groq") {
      res = await fetch("https://api.groq.com/openai/v1/models", {
        headers: { Authorization: `Bearer ${key}` },
      });
    } else {
      res = await fetch("https://generativelanguage.googleapis.com/v1beta/models", {
        headers: { "x-goog-api-key": key },
      });
    }

    if (!res.ok) {
      const err = await res.json().catch(() => null);
      const rawMsg = err?.error?.message || err?.message || res.statusText || "Request failed";
      return { ok: false, model: fallback, message: formatProviderError(res.status, rawMsg, key) };
    }

    const data = await res.json().catch(() => null);
    const list: Array<{ id: string; supportedGenerationMethods?: string[] }> =
      provider === "gemini"
        ? Array.isArray(data?.models)
          ? data.models.map((m: { name?: string; supportedGenerationMethods?: string[] }) => ({
              id: m.name || "",
              supportedGenerationMethods: m.supportedGenerationMethods,
            }))
          : []
        : Array.isArray(data?.data)
        ? data.data.map((m: { id?: string }) => ({ id: m.id || "" }))
        : [];

    const usableCandidates = list.filter((m) => {
      if (!m?.id || isIgnoredModel(m.id)) return false;
      if (provider === "gemini" && Array.isArray(m.supportedGenerationMethods)) {
        return m.supportedGenerationMethods.includes("generateContent");
      }
      return true;
    });

    if (usableCandidates.length === 0) {
      return {
        ok: false,
        model: fallback,
        message: "Provider returned no usable chat models.",
      };
    }

    const chosen = selectBestChatModel(provider, list);
    return { ok: true, model: chosen, message: "Key works" };
  } catch {
    return {
      ok: false,
      model: fallback,
      message: "Cannot reach the provider. Check your connection.",
    };
  }
}

export async function testProviderKey(
  provider: ExternalAIProvider,
  apiKey: string
): Promise<{ ok: boolean; model: string; message: string }> {
  return fetchBestProviderModel(provider, apiKey);
}

export interface StreamEvent {
  type: "thinking" | "token";
  content: string;
}

function buildSystemContext(repo: AnalyzedRepo, fileContext?: string): string {
  const deps = repo.packageJson?.dependencies
    ? Object.keys(repo.packageJson.dependencies as Record<string, string>).slice(0, 15).join(", ")
    : "None detected";
  const topFiles = repo.files.slice(0, 25).map((f) => f.path).join("\n");

  return `You are RepoAI, an expert senior software architect analyzing the repository "${repo.fullName}".
Description: ${repo.description}
Primary Language: ${repo.language}
Total Files: ${repo.totalFiles}
Key Dependencies: ${deps}
${fileContext ? `Focused File: ${fileContext}` : ""}
Sample File Tree:
${topFiles}

Respond concisely in clean GitHub-flavored Markdown with code blocks where helpful.`;
}

function generateSmartLocalResponse(
  prompt: string,
  repo: AnalyzedRepo,
  fileContext?: string
): string {
  const q = prompt.toLowerCase();
  const deps = repo.packageJson?.dependencies
    ? Object.keys(repo.packageJson.dependencies as Record<string, string>)
    : [];
  const topLangs = Object.entries(repo.languages)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 4)
    .map(([l, c]) => `${l} (${c} files)`)
    .join(", ");

  if (fileContext) {
    const fileName = fileContext.split("/").pop() || fileContext;
    const fileObj = repo.files.find((f) => f.path === fileContext);
    const layer = fileContext.includes("components")
      ? "UI component"
      : fileContext.includes("hooks")
      ? "state and hooks"
      : fileContext.includes("lib") || fileContext.includes("utils")
      ? "shared utility"
      : "project configuration";

    return `### ${fileName}

This file lives at \`${fileContext}\` (${fileObj?.language || repo.language}${
      fileObj?.size ? `, ${(fileObj.size / 1024).toFixed(1)} KB` : ""
    }) and belongs to the ${layer} layer of ${repo.fullName}.

### Key Observations
1. Role in codebase: Handles ${layer} responsibilities and integrates with the surrounding modules in this directory.
2. Maintainability: Keep side effects isolated, validate external inputs early, and export clean types so callers stay decoupled.

\`\`\`ts
// Recommended guard pattern when consuming values in ${fileName}
export function assertDefined<T>(value: T | null | undefined, label: string): T {
  if (value == null) throw new Error(\`Missing required \${label}\`);
  return value;
}
\`\`\``;
  }

  if (q.includes("issue") || q.includes("bug") || q.includes("debt") || q.includes("security")) {
    const items = repo.techDebtItems
      .map((i, idx) => `${idx + 1}. [${i.severity.toUpperCase()}] ${i.title}: ${i.description}`)
      .join("\n");
    return `### Code Quality Scan for ${repo.fullName}

I scanned ${repo.totalFiles} indexed files and found ${repo.techDebtItems.length} items to review:

${items || "No technical debt signals were detected."}

You can filter and check off each item in the Tech Debt tab on the right.`;
  }

  if (q.includes("depend") || q.includes("stack") || q.includes("package")) {
    return `### Dependencies and Tech Stack

${repo.fullName} is built with ${topLangs || repo.language}.

${
  deps.length > 0
    ? `Top declared packages (${deps.length} total): ${deps
        .slice(0, 10)
        .map((d) => `\`${d}\``)
        .join(", ")}.`
    : "No package.json dependencies were found at the repository root."
}

Open the Code Map or Summary tab in the right pane to see where these packages are imported.`;
  }

  if (q.includes("architect") || q.includes("explain") || q.includes("structure") || q.includes("overview")) {
    const sampleDirs = Array.from(
      new Set(repo.files.map((f) => f.path.split("/")[0]).filter(Boolean))
    ).slice(0, 8);
    return `### Architecture Overview

${repo.description ? `${repo.description}\n\n` : ""}${repo.fullName} uses ${
      topLangs || repo.language
    } across ${repo.totalFiles} files. Its top-level structure is organized around ${sampleDirs
      .map((d) => `\`${d}/\``)
      .join(", ")}.

You can open the Code Map tab to inspect module relationships, or type \`@\` here to ask about any specific file.`;
  }

  return `I indexed ${repo.fullName} (${repo.totalFiles} files, main language ${repo.mainLanguage || repo.language}).

For your question "${prompt.slice(0, 80)}": the project uses ${topLangs || repo.language}${
    deps.length > 0 ? ` with ${deps.slice(0, 4).map((d) => `\`${d}\``).join(", ")}` : ""
  }, and its key entry points include ${repo.startHere
    .slice(0, 4)
    .map((s) => `\`${s.path}\``)
    .join(", ")}.

Type \`@\` to attach a specific file for a deeper explanation, or connect an external AI provider in Settings.`;
}

export async function* streamChatResponse(
  prompt: string,
  repo: AnalyzedRepo,
  fileContext?: string,
  signal?: AbortSignal
): AsyncGenerator<StreamEvent> {
  const settings = getAISettings();

  const thinkingSteps = [
    `Indexing ${repo.fullName} (${repo.totalFiles} files)...`,
    fileContext
      ? `Reading context for ${fileContext}...`
      : `Inspecting ${repo.language} modules & dependency graph...`,
    settings.provider !== "repoai"
      ? `Connecting to ${
          settings.provider === "openai"
            ? "OpenAI"
            : settings.provider === "groq"
            ? "Groq"
            : "Google Gemini"
        }...`
      : "Generating response...",
  ];

  for (const step of thinkingSteps) {
    if (signal?.aborted) return;
    yield { type: "thinking", content: step };
  }

  if (settings.provider !== "repoai" && !settings.apiKey.trim()) {
    throw new Error("Invalid API key. Please pass a valid API key.");
  }

  if (USE_BACKEND_AI_PROXY && settings.provider !== "repoai") {
    const apiBase = getApiBaseUrl();
    if (!apiBase) {
      throw new Error("Cannot reach the provider. Check your connection.");
    }
    let res: Response;
    try {
      res = await fetch(`${apiBase}/api/chat`, {
        method: "POST",
        signal,
        headers: {
          "Content-Type": "application/json",
          ...getBackendOwnKeyHeaders(settings),
        },
        body: JSON.stringify({
          repoId: repo.id,
          prompt,
          fileContext,
        }),
      });
    } catch (err) {
      if (signal?.aborted || (err instanceof DOMException && err.name === "AbortError")) return;
      throw new Error("Cannot reach the provider. Check your connection.");
    }
    if (!res.ok) {
      const errBody = await res.json().catch(() => null);
      const rawMsg = errBody?.error?.message || errBody?.message || res.statusText || "Request failed";
      throw new Error(formatProviderError(res.status, rawMsg, settings.apiKey));
    }
    const data = await res.json().catch(() => null);
    const text = typeof data?.content === "string" ? data.content : "";
    if (!text) throw new Error("Provider returned an empty response.");
    for (const word of text.split(/(\s+)/)) {
      if (signal?.aborted) return;
      yield { type: "token", content: word };
      await new Promise((r) => setTimeout(r, 12));
    }
    return;
  }

  // Optional OpenAI / Groq OpenAI-compatible streaming
  if ((settings.provider === "openai" || settings.provider === "groq") && settings.apiKey) {
    const endpoint =
      settings.provider === "groq"
        ? "https://api.groq.com/openai/v1/chat/completions"
        : "https://api.openai.com/v1/chat/completions";
    const model = settings.model.trim() || PROVIDER_DEFAULT_MODELS[settings.provider];
    let res: Response;
    try {
      res = await fetch(endpoint, {
        method: "POST",
        signal,
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${settings.apiKey}`,
        },
        body: JSON.stringify({
          model,
          stream: true,
          messages: [
            { role: "system", content: buildSystemContext(repo, fileContext) },
            { role: "user", content: prompt },
          ],
        }),
      });
    } catch (err) {
      if (signal?.aborted || (err instanceof DOMException && err.name === "AbortError")) return;
      throw new Error("Cannot reach the provider. Check your connection.");
    }

    if (!res.ok) {
      const errBody = await res.json().catch(() => null);
      const reason = errBody?.error?.message || errBody?.message || res.statusText || "Request failed";
      throw new Error(formatProviderError(res.status, reason, settings.apiKey));
    }
    if (!res.body) {
      throw new Error("Provider returned an empty response stream.");
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      const chunk = decoder.decode(value, { stream: true });
      for (const line of chunk.split("\n")) {
        if (line.startsWith("data: ") && !line.includes("[DONE]")) {
          try {
            const json = JSON.parse(line.slice(6));
            const token = json.choices?.[0]?.delta?.content;
            if (token) yield { type: "token", content: token };
          } catch {
            // ignore malformed SSE chunk
          }
        }
      }
    }
    return;
  }

  // Optional BYOK Gemini non-streaming fallback streamed smoothly
  if (settings.provider === "gemini" && settings.apiKey) {
    const model = settings.model.trim() || PROVIDER_DEFAULT_MODELS.gemini;
    let res: Response;
    try {
      res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
          model
        )}:generateContent`,
        {
          method: "POST",
          signal,
          headers: {
            "Content-Type": "application/json",
            "x-goog-api-key": settings.apiKey,
          },
          body: JSON.stringify({
            contents: [
              {
                parts: [{ text: `${buildSystemContext(repo, fileContext)}\n\nUser: ${prompt}` }],
              },
            ],
          }),
        }
      );
    } catch (err) {
      if (signal?.aborted || (err instanceof DOMException && err.name === "AbortError")) return;
      throw new Error("Cannot reach the provider. Check your connection.");
    }

    if (!res.ok) {
      const errBody = await res.json().catch(() => null);
      const reason = errBody?.error?.message || errBody?.message || res.statusText || "Request failed";
      throw new Error(formatProviderError(res.status, reason, settings.apiKey));
    }

    const data = await res.json();
    const text = data.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!text) {
      throw new Error("Provider returned an empty response.");
    }
    const words = text.split(/(\s+)/);
    for (const word of words) {
      if (signal?.aborted) return;
      yield { type: "token", content: word };
      await new Promise((r) => setTimeout(r, 12));
    }
    return;
  }

  // Basic mode local fallback (only when provider === "repoai" and no backend is connected)
  const fullText = generateSmartLocalResponse(prompt, repo, fileContext);
  const words = fullText.split(/(\s+)/);
  for (const word of words) {
    if (signal?.aborted) return;
    yield { type: "token", content: word };
    await new Promise((r) => setTimeout(r, 16));
  }
}

export interface VerifiedClaim {
  text: string;
  evidence: string;
}

export interface RepoSummaryInsights {
  claims: VerifiedClaim[];
  folderDescriptions: Record<string, string>;
  modelLabel: string;
}

function buildDeterministicSummary(repo: AnalyzedRepo): RepoSummaryInsights {
  const fileSet = new Set(repo.files.map((f) => f.path));
  const claims: VerifiedClaim[] = [];

  const readmePath = repo.files.find((f) => f.path.toLowerCase() === "readme.md")?.path;
  const manifestPath =
    repo.dependencies[0]?.source ||
    repo.files.find((f) =>
      ["package.json", "requirements.txt", "pyproject.toml", "go.mod", "pom.xml"].includes(f.path)
    )?.path;
  const entryPath =
    repo.startHere.find((s) => !s.path.toLowerCase().includes("readme"))?.path || repo.files[0]?.path;

  // 1. README / Project Description
  if (!repo.hasReadme) {
    const fallbackEvidence = manifestPath || entryPath || "";
    if (fallbackEvidence) {
      claims.push({
        text: "No README found.",
        evidence: fallbackEvidence,
      });
    }
  } else if (readmePath) {
    const rawParagraphs = (repo.artifacts.readme || "")
      .split(/\n\s*\n/)
      .map((block) =>
        block
          .split("\n")
          .map((l) => l.trim())
          .filter(
            (l) =>
              l.length > 0 &&
              !l.startsWith("#") &&
              !l.startsWith("!") &&
              !l.startsWith("[!") &&
              !l.startsWith("<") &&
              !l.startsWith("```") &&
              !l.startsWith("|")
          )
          .join(" ")
          .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
          .replace(/[`*_>]/g, "")
          .replace(/\u2014/g, ", ")
          .replace(/\s+/g, " ")
          .trim()
      )
      .filter((p) => p.length > 35 && !p.startsWith("-") && !p.startsWith("*"));

    for (const para of rawParagraphs.slice(0, 2)) {
      claims.push({
        text: para.endsWith(".") ? para : `${para}.`,
        evidence: readmePath,
      });
    }

    if (claims.length === 0 && repo.description) {
      claims.push({
        text: repo.description.endsWith(".") ? repo.description : `${repo.description}.`,
        evidence: readmePath,
      });
    }
  }

  if (claims.length === 0 && repo.description && (manifestPath || entryPath)) {
    claims.push({
      text: repo.description.endsWith(".") ? repo.description : `${repo.description}.`,
      evidence: manifestPath || entryPath!,
    });
  }

  // 2. Language, Scale & Source Breakdown
  if (repo.mainLanguage !== "Unknown" && entryPath && fileSet.has(entryPath)) {
    const topLangs = repo.languageBreakdown
      .slice(0, 3)
      .map((l) => `${l.language} (${l.share}%)`)
      .join(", ");
    claims.push({
      text: topLangs
        ? `The codebase spans ${repo.totalFiles.toLocaleString()} indexed files across ${repo.topFolders.length} top-level directories, led by ${topLangs}.`
        : `The codebase is primarily written in ${repo.mainLanguage} across ${repo.totalFiles.toLocaleString()} indexed files.`,
      evidence: entryPath,
    });
  }

  // 3. Architecture & Top-Level Organization
  if (repo.topFolders.length > 0 && entryPath && fileSet.has(entryPath)) {
    const folderList = repo.topFolders
      .slice(0, 4)
      .map((f) => `${f.name} (${f.fileCount} files)`)
      .join(", ");
    claims.push({
      text: `Source files are organized around ${folderList}${
        repo.extraFolderCount > 0 ? `, along with ${repo.extraFolderCount} additional directories` : ""
      }.`,
      evidence: entryPath,
    });
  }

  // 4. Dependencies, Frameworks & Build Scripts
  if (repo.dependencies.length > 0 && manifestPath && fileSet.has(manifestPath)) {
    const topPkgs = repo.mainPackages.slice(0, 5).map((p) => p.name).join(", ");
    const scripts = repo.packageJson?.scripts
      ? Object.keys(repo.packageJson.scripts as Record<string, string>).slice(0, 4)
      : [];
    const scriptText =
      scripts.length > 0 ? ` Available workflow scripts include ${scripts.join(", ")}.` : "";

    claims.push({
      text: `${manifestPath} declares ${repo.dependencies.length} total dependencies${
        topPkgs ? `, notably ${topPkgs}` : ""
      }.${scriptText}`,
      evidence: manifestPath,
    });
  }

  // 5. Entry Points & Reading Path
  const codeEntry = repo.startHere.find(
    (s) => !s.path.toLowerCase().includes("readme") && s.path !== manifestPath
  );
  if (codeEntry && fileSet.has(codeEntry.path)) {
    claims.push({
      text: `Execution and core wiring begin at ${codeEntry.path} (${codeEntry.reason.toLowerCase()}).`,
      evidence: codeEntry.path,
    });
  }

  return {
    claims: claims.filter((c) => fileSet.has(c.evidence)).slice(0, 7),
    folderDescriptions: {},
    modelLabel: "Basic mode",
  };
}

export async function generateRepoSummaryInsights(
  repo: AnalyzedRepo,
  signal?: AbortSignal
): Promise<RepoSummaryInsights> {
  const settings = getAISettings();
  const fileSet = new Set(repo.files.map((f) => f.path));

  if (settings.provider === "repoai" || !settings.apiKey.trim()) {
    return buildDeterministicSummary(repo);
  }

  const folderNames = repo.topFolders.map((f) => `${f.name} (${f.fileCount} files)`).join(", ");
  const topFiles = repo.startHere.map((s) => s.path).join(", ");
  const depsList = repo.dependencies.slice(0, 15).map((d) => d.name).join(", ");
  const readmeSnippet = repo.hasReadme ? (repo.artifacts.readme || "").slice(0, 3000) : "NO_README";

  const prompt = `Analyze repository "${repo.fullName}" strictly from the facts below.
Return ONLY valid JSON with this exact shape:
{
  "claims": [
    { "text": "Plain sentence.", "evidence": "exact/file/path" }
  ],
  "folderDescriptions": {
    "folderName": "Short plain description of what is inside"
  }
}
Rules:
- claims: 5 to 7 detailed, informative plain sentences giving a thorough overview of the entire repository: what the project does, who uses it, core features, how the architecture and directories are organized, build tooling and dependencies, and where execution starts.
- If README is NO_README, start the first claim with "No README found." and describe only from manifests and files.
- Never include apologies, guesses, model instructions, emojis, or em dashes.
- Every claim.evidence MUST be an exact file path from the provided file list.
- folderDescriptions: concise one-line description for each top-level folder based only on its name and files.

Description: ${repo.description || "None"}
Main language: ${repo.mainLanguage}
Top-level folders: ${folderNames}
Key files: ${topFiles}
Dependencies: ${depsList || "None"}
Available file paths sample: ${repo.files.slice(0, 40).map((f) => f.path).join(", ")}
README excerpt:
${readmeSnippet}`;

  let rawJsonText = "";
  const model = settings.model.trim() || PROVIDER_DEFAULT_MODELS[settings.provider];

  if (USE_BACKEND_AI_PROXY) {
    const apiBase = getApiBaseUrl();
    if (!apiBase) {
      throw new Error("Cannot reach the provider. Check your connection.");
    }
    let res: Response;
    try {
      res = await fetch(`${apiBase}/api/summary`, {
        method: "POST",
        signal,
        headers: {
          "Content-Type": "application/json",
          ...getBackendOwnKeyHeaders(settings),
        },
        body: JSON.stringify({ repoId: repo.id, prompt }),
      });
    } catch (err) {
      if (signal?.aborted || (err instanceof DOMException && err.name === "AbortError")) {
        throw err;
      }
      throw new Error("Cannot reach the provider. Check your connection.");
    }
    if (!res.ok) {
      const errBody = await res.json().catch(() => null);
      const reason = errBody?.error?.message || errBody?.message || res.statusText || "Request failed";
      throw new Error(formatProviderError(res.status, reason, settings.apiKey));
    }
    const data = await res.json();
    rawJsonText = typeof data?.content === "string" ? data.content : JSON.stringify(data);
  } else if (settings.provider === "openai" || settings.provider === "groq") {
    const endpoint =
      settings.provider === "groq"
        ? "https://api.groq.com/openai/v1/chat/completions"
        : "https://api.openai.com/v1/chat/completions";

    let res: Response;
    try {
      res = await fetch(endpoint, {
        method: "POST",
        signal,
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${settings.apiKey}`,
        },
        body: JSON.stringify({
          model,
          temperature: 0.2,
          messages: [{ role: "user", content: prompt }],
        }),
      });
    } catch (err) {
      if (signal?.aborted || (err instanceof DOMException && err.name === "AbortError")) {
        throw err;
      }
      throw new Error("Cannot reach the provider. Check your connection.");
    }

    if (!res.ok) {
      const errBody = await res.json().catch(() => null);
      const reason = errBody?.error?.message || errBody?.message || res.statusText || "Request failed";
      throw new Error(formatProviderError(res.status, reason, settings.apiKey));
    }

    const data = await res.json();
    rawJsonText = data.choices?.[0]?.message?.content || "";
  } else if (settings.provider === "gemini") {
    let res: Response;
    try {
      res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
          model
        )}:generateContent`,
        {
          method: "POST",
          signal,
          headers: {
            "Content-Type": "application/json",
            "x-goog-api-key": settings.apiKey,
          },
          body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }] }],
          }),
        }
      );
    } catch (err) {
      if (signal?.aborted || (err instanceof DOMException && err.name === "AbortError")) {
        throw err;
      }
      throw new Error("Cannot reach the provider. Check your connection.");
    }

    if (!res.ok) {
      const errBody = await res.json().catch(() => null);
      const reason = errBody?.error?.message || errBody?.message || res.statusText || "Request failed";
      throw new Error(formatProviderError(res.status, reason, settings.apiKey));
    }

    const data = await res.json();
    rawJsonText = data.candidates?.[0]?.content?.parts?.[0]?.text || "";
  }

  const jsonMatch = rawJsonText.match(/\{[\s\S]*\}/);
  if (jsonMatch) {
    const parsed = JSON.parse(jsonMatch[0]) as {
      claims?: VerifiedClaim[];
      folderDescriptions?: Record<string, string>;
    };

    const verifiedClaims = (parsed.claims || [])
      .filter(
        (c) =>
          c &&
          typeof c.text === "string" &&
          c.text.trim().length > 0 &&
          typeof c.evidence === "string" &&
          fileSet.has(c.evidence.trim())
      )
      .map((c) => ({
        text: c.text.replace(/\u2014/g, ", ").trim(),
        evidence: c.evidence.trim(),
      }))
      .slice(0, 7);

    if (verifiedClaims.length > 0) {
      return {
        claims: verifiedClaims,
        folderDescriptions: parsed.folderDescriptions || {},
        modelLabel: model,
      };
    }
  }

  throw new Error("Provider returned an unparseable or unverified summary response.");
}
