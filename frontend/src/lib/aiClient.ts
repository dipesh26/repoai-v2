import { AnalyzedRepo } from "./repoAnalyzer";
import { USE_BACKEND_AI_PROXY } from "@/config";
import { getValidSupabaseToken } from "@/hooks/useAuth";
import type { ChatCitation } from "@/hooks/useWorkspaceStore";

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

export type StreamEvent =
  | { type: "thinking"; content: string }
  | { type: "token"; content: string }
  | { type: "citation"; path: string; startLine: number; endLine: number }
  | { type: "check"; unverifiedNames?: string[]; removedSentences?: number }
  | { type: "done"; model?: string; tokens?: number }
  | { type: "error"; code?: string; message?: string };

export class ChatStreamError extends Error {
  code?: string;
  retryAfterS?: number;
  httpStatus?: number;

  constructor(message: string, opts?: { code?: string; retryAfterS?: number; httpStatus?: number }) {
    super(message);
    this.name = "ChatStreamError";
    this.code = opts?.code;
    this.retryAfterS = opts?.retryAfterS;
    this.httpStatus = opts?.httpStatus;
  }
}

export interface ChatHistoryTurn {
  role: "user" | "assistant";
  content: string;
}

export interface StreamChatOptions {
  sessionId?: string;
  fileContext?: string;
  history?: ChatHistoryTurn[];
  signal?: AbortSignal;
}

function parseChatNdjsonLine(line: string): StreamEvent | null {
  const trimmed = line.trim();
  if (!trimmed) return null;
  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(trimmed) as Record<string, unknown>;
  } catch {
    return null;
  }
  const type = typeof parsed.type === "string" ? parsed.type : "";
  if (type === "thinking") {
    return { type: "thinking", content: typeof parsed.content === "string" ? parsed.content : "" };
  }
  if (type === "token") {
    return { type: "token", content: typeof parsed.content === "string" ? parsed.content : "" };
  }
  if (type === "citation" && typeof parsed.path === "string") {
    const startLine = typeof parsed.startLine === "number" ? parsed.startLine : 1;
    const endLine = typeof parsed.endLine === "number" ? parsed.endLine : startLine;
    return { type: "citation", path: parsed.path, startLine, endLine };
  }
  if (type === "check") {
    const unverifiedNames = Array.isArray(parsed.unverifiedNames)
      ? parsed.unverifiedNames.filter((n): n is string => typeof n === "string")
      : undefined;
    const removedSentences =
      typeof parsed.removedSentences === "number" ? parsed.removedSentences : undefined;
    return { type: "check", unverifiedNames, removedSentences };
  }
  if (type === "done") {
    return {
      type: "done",
      model: typeof parsed.model === "string" ? parsed.model : undefined,
      tokens: typeof parsed.tokens === "number" ? parsed.tokens : undefined,
    };
  }
  if (type === "error") {
    return {
      type: "error",
      code: typeof parsed.code === "string" ? parsed.code : undefined,
      message: typeof parsed.message === "string" ? parsed.message : undefined,
    };
  }
  return null;
}

const LOCAL_FILE_MAX_CHARS = 100_000;
const LOCAL_CHAT_MAX_FILES = 5;

const CHAT_STOP_WORDS = new Set([
  "the", "and", "for", "with", "how", "what", "why", "where", "when", "does",
  "this", "that", "are", "was", "from", "into", "about", "which", "can", "you",
  "please", "explain", "file", "files", "code", "repo", "repository", "project",
  "work", "works", "used", "use", "show", "tell", "me", "its", "not",
]);

const ENTRY_BASENAMES = new Set([
  "main.py", "app.py", "index.py", "cli.py", "server.py", "__init__.py",
  "index.ts", "index.tsx", "index.js", "index.jsx", "main.ts", "main.tsx",
  "main.js", "main.jsx", "app.ts", "app.tsx", "app.js", "app.jsx",
  "server.ts", "server.js", "main.go", "lib.rs", "main.rs",
  "package.json", "pyproject.toml", "go.mod", "cargo.toml",
]);

const LOW_PRIORITY_DIRS = new Set([
  "dist", "build", "out", "coverage", "vendor", "third_party", "__pycache__",
  ".next", ".nuxt", ".venv", "venv", "tests", "test", "__tests__",
]);

const SECRET_CONTENT_PATTERNS = [
  /-----BEGIN (?:[A-Z0-9 ]+ )?PRIVATE KEY-----/,
  /\bsk-[A-Za-z0-9_-]{16,}\b/,
  /\bsk-ant-[A-Za-z0-9_-]{16,}\b/,
  /\bgsk_[A-Za-z0-9_-]{16,}\b/,
  /\bAIza[0-9A-Za-z_-]{20,}\b/,
  /\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{20,}\b/,
  /\bgithub_pat_[A-Za-z0-9_]{20,}\b/,
  /\bAKIA[0-9A-Z]{16}\b/,
  /\bxox[baprs]-[A-Za-z0-9-]{10,}\b/,
];

function isAllowedEnvFile(baseLower: string): boolean {
  return (
    baseLower === ".env.example" ||
    baseLower === ".env.sample" ||
    baseLower === ".env.template"
  );
}

export function isSensitiveLocalFile(path: string, content: string): boolean {
  const baseLower = (path.split("/").pop() || path).toLowerCase();
  if (baseLower.startsWith(".env") && !isAllowedEnvFile(baseLower)) {
    return true;
  }
  if (baseLower.endsWith(".pem") || baseLower.endsWith(".key")) {
    return true;
  }
  if (content.includes("\u0000")) {
    return true;
  }
  return SECRET_CONTENT_PATTERNS.some((re) => re.test(content));
}

function extractQuestionTerms(texts: string[]): string[] {
  const terms: string[] = [];
  const seen = new Set<string>();
  for (const text of texts) {
    const matches = text.match(/[A-Za-z_][\w.-]{2,}/g) || [];
    for (const w of matches) {
      const cleaned = w.toLowerCase().replace(/^[.-]+|[.-]+$/g, "");
      const parts = [cleaned, ...w.split(/[_.-]/).map((p) => p.toLowerCase())];
      for (const p of parts) {
        if (p.length > 2 && !CHAT_STOP_WORDS.has(p) && !seen.has(p)) {
          seen.add(p);
          terms.push(p);
        }
      }
    }
  }
  return terms;
}

export function selectLocalFilesForChat(
  repo: AnalyzedRepo,
  prompt: string,
  fileContext?: string,
  history: ChatHistoryTurn[] = []
): Array<{ path: string; content: string }> {
  const eligible = repo.files.filter(
    (f): f is typeof f & { content: string } =>
      f.type === "blob" &&
      typeof f.content === "string" &&
      f.content.length > 0 &&
      f.content.length <= LOCAL_FILE_MAX_CHARS &&
      !isSensitiveLocalFile(f.path, f.content)
  );

  if (eligible.length === 0) return [];

  const recentUserTexts = history
    .filter((h) => h.role === "user")
    .slice(-2)
    .map((h) => h.content);
  const terms = extractQuestionTerms([prompt, ...recentUserTexts]);

  const scored = eligible.map((f) => {
    const lowerPath = f.path.toLowerCase();
    const parts = lowerPath.split("/");
    const base = parts[parts.length - 1] || lowerPath;
    const dotIdx = base.lastIndexOf(".");
    const stem = dotIdx > 0 ? base.slice(0, dotIdx) : base;
    const dirs = parts.slice(0, -1);

    let score = 0;
    let contentLower: string | null = null;

    for (const t of terms) {
      if (t === lowerPath || t === base) {
        score += 100;
      } else if (t === stem) {
        score += 20;
      } else if (dirs.includes(t)) {
        score += 6;
      } else if (t.length > 3 && base.includes(t)) {
        score += 4;
      }

      if (contentLower === null) {
        contentLower = f.content.toLowerCase();
      }
      if (contentLower.includes(t)) {
        score += 8;
      }
    }

    if (score > 0) {
      const depth = parts.length - 1;
      const hasLowPriority = dirs.some((d) => LOW_PRIORITY_DIRS.has(d));
      score -= depth + (hasLowPriority ? 8 : 0);
    }

    return { file: f, score };
  });

  const ranked = scored
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score || a.file.path.localeCompare(b.file.path))
    .map((item) => item.file);

  const readmeFiles = eligible.filter((f) => {
    const base = (f.path.split("/").pop() || f.path).toLowerCase();
    return base.startsWith("readme");
  });
  const startHereSet = new Set(repo.startHere.map((s) => s.path));
  const startHereFiles = eligible.filter((f) => startHereSet.has(f.path));
  const entryFiles = eligible
    .filter((f) => ENTRY_BASENAMES.has((f.path.split("/").pop() || f.path).toLowerCase()))
    .sort((a, b) => a.path.split("/").length - b.path.split("/").length || a.path.localeCompare(b.path));

  const fallback = [...readmeFiles, ...startHereFiles, ...entryFiles];
  const attached = fileContext ? eligible.find((f) => f.path === fileContext) : undefined;

  const chosen: Array<{ path: string; content: string }> = [];
  const seenPaths = new Set<string>();

  const addFile = (f: { path: string; content: string } | undefined) => {
    if (!f || seenPaths.has(f.path) || chosen.length >= LOCAL_CHAT_MAX_FILES) return;
    seenPaths.add(f.path);
    chosen.push({ path: f.path, content: f.content });
  };

  addFile(attached);
  for (const f of ranked) {
    addFile(f);
  }
  const fallbackToAdd = ranked.length < 2 ? fallback : fallback.slice(0, 1);
  for (const f of fallbackToAdd) {
    addFile(f);
  }
  if (chosen.length === 0) {
    for (const f of eligible) {
      addFile(f);
    }
  }

  return chosen;
}

async function* streamBackendChat(
  endpointPath: "/api/chat" | "/api/chat/local",
  body: Record<string, unknown>,
  signal?: AbortSignal
): AsyncGenerator<StreamEvent> {
  const apiBase = getApiBaseUrl();
  if (!apiBase) {
    throw new ChatStreamError("Backend is not configured (VITE_API_BASE_URL is missing).");
  }

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };

  if (import.meta.env.DEV) {
    const devAccessKey = (import.meta.env.VITE_DEV_ACCESS_KEY as string | undefined)?.trim();
    if (devAccessKey) {
      headers["x-access-key"] = devAccessKey;
    }
  }

  const supabaseToken = await getValidSupabaseToken().catch(() => null);
  if (supabaseToken) {
    headers.Authorization = `Bearer ${supabaseToken}`;
  }

  let res: Response;
  try {
    res = await fetch(`${apiBase}${endpointPath}`, {
      method: "POST",
      signal,
      headers,
      body: JSON.stringify(body),
    });
  } catch (err) {
    if (signal?.aborted || (err instanceof DOMException && err.name === "AbortError")) return;
    throw new ChatStreamError("Cannot reach the server. Check your connection and try again.");
  }

  if (!res.ok) {
    let errBody: Record<string, unknown> | null = null;
    try {
      errBody = (await res.json()) as Record<string, unknown>;
    } catch {
      errBody = null;
    }

    const code = typeof errBody?.error === "string" ? errBody.error : undefined;
    const rawMsg = typeof errBody?.message === "string" ? errBody.message : undefined;
    const retryAfterS =
      typeof errBody?.retryAfterS === "number" && errBody.retryAfterS > 0
        ? Math.ceil(errBody.retryAfterS)
        : undefined;

    if (res.status === 429) {
      const waitText = retryAfterS ? ` Try again in ${retryAfterS}s.` : " Try again shortly.";
      const baseMsg =
        rawMsg || (code === "busy" ? "The server is busy right now." : "Rate limit reached.");
      throw new ChatStreamError(`${baseMsg}${waitText}`, {
        code: code || "limit",
        retryAfterS,
        httpStatus: 429,
      });
    }

    if (res.status === 401 || code === "bad_key") {
      throw new ChatStreamError(rawMsg || "Access denied. Check your backend access key.", {
        code: "bad_key",
        httpStatus: 401,
      });
    }

    throw new ChatStreamError(rawMsg || `Chat request failed (HTTP ${res.status}).`, {
      code,
      httpStatus: res.status,
    });
  }

  if (!res.body) {
    throw new ChatStreamError("Server returned an empty response stream.");
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split("\n");
      buffer = lines.pop() ?? "";
      for (const line of lines) {
        const ev = parseChatNdjsonLine(line);
        if (ev) yield ev;
      }
    }
    buffer += decoder.decode();
    if (buffer.trim()) {
      for (const line of buffer.split("\n")) {
        const ev = parseChatNdjsonLine(line);
        if (ev) yield ev;
      }
    }
  } catch (err) {
    if (signal?.aborted || (err instanceof DOMException && err.name === "AbortError")) {
      await reader.cancel().catch(() => undefined);
      return;
    }
    throw new ChatStreamError(
      err instanceof Error ? err.message : "The chat stream disconnected before finishing."
    );
  }
}

export async function* streamChatResponse(
  prompt: string,
  repo: AnalyzedRepo,
  options: StreamChatOptions = {}
): AsyncGenerator<StreamEvent> {
  const { sessionId = "", fileContext, history = [], signal } = options;

  const trimmedHistory = history
    .filter((h) => (h.role === "user" || h.role === "assistant") && h.content.trim().length > 0)
    .slice(-8)
    .map((h) => ({
      role: h.role,
      content: h.content.slice(0, 4000),
    }));

  if (repo.source === "local") {
    const hasContents = repo.files.some(
      (f) => typeof f.content === "string" && f.content.length > 0
    );
    if (!hasContents) {
      throw new ChatStreamError("Upload the folder again to chat", {
        code: "local_reupload_required",
      });
    }

    const selectedFiles = selectLocalFilesForChat(repo, prompt, fileContext, trimmedHistory);
    if (selectedFiles.length === 0) {
      throw new ChatStreamError(
        "No eligible non-sensitive text files (up to 100,000 characters) were found in this folder.",
        { code: "no_eligible_files" }
      );
    }

    yield* streamBackendChat(
      "/api/chat/local",
      {
        sessionId,
        message: prompt.slice(0, 4000),
        files: selectedFiles,
        ...(fileContext ? { fileContext } : {}),
        history: trimmedHistory,
      },
      signal
    );
    return;
  }

  yield* streamBackendChat(
    "/api/chat",
    {
      sessionId,
      repoId: repo.fullName,
      commitSha: repo.commitSha || "",
      message: prompt.slice(0, 4000),
      ...(fileContext ? { fileContext } : {}),
      history: trimmedHistory,
    },
    signal
  );
}

export type { ChatCitation };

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
  generatedReadme?: string;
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

  // 1. README / Project Description (GitHub only; local folders show file-computed facts only)
  if (repo.source !== "local") {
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
  }

  // 2. Language, Scale & Source Breakdown
  if (entryPath && fileSet.has(entryPath)) {
    const topLangs = repo.languageBreakdown
      .slice(0, 3)
      .map((l) => `${l.language} (${l.share}%)`)
      .join(", ");
    if (topLangs) {
      claims.push({
        text: `The codebase spans ${repo.totalFiles.toLocaleString()} indexed files across ${repo.topFolders.length} top-level directories, led by ${topLangs}.`,
        evidence: entryPath,
      });
    } else if (repo.mainLanguage !== "Unknown") {
      claims.push({
        text: `The codebase is primarily written in ${repo.mainLanguage} across ${repo.totalFiles.toLocaleString()} indexed files.`,
        evidence: entryPath,
      });
    } else {
      claims.push({
        text: `The folder contains ${repo.totalFiles.toLocaleString()} indexed files across ${repo.topFolders.length} top-level directories.`,
        evidence: entryPath,
      });
    }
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
    modelLabel: "",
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

const LOCAL_SUMMARY_MAX_FILES = 12;
const LOCAL_SUMMARY_MAX_PATHS = 5000;

const MANIFEST_BASENAMES = new Set([
  "package.json",
  "pyproject.toml",
  "requirements.txt",
  "go.mod",
  "cargo.toml",
  "pom.xml",
  "build.gradle",
  "build.gradle.kts",
  "gemfile",
  "composer.json",
  "tsconfig.json",
]);

function isNeverSendLocalFile(path: string, content: string): boolean {
  const baseLower = (path.split("/").pop() || path).toLowerCase();
  if (baseLower.startsWith(".env")) return true;
  if (baseLower.endsWith(".pem") || baseLower.endsWith(".key")) return true;
  return isSensitiveLocalFile(path, content);
}

function isValidLocalSummaryPath(path: string): boolean {
  return path.length > 0 && path.length <= 300 && !path.includes("\n") && !path.includes("\r");
}

export function selectLocalFilesForSummary(repo: AnalyzedRepo): {
  paths: string[];
  files: Array<{ path: string; content: string }>;
} {
  const eligible = repo.files.filter(
    (f): f is typeof f & { content: string } =>
      f.type === "blob" &&
      isValidLocalSummaryPath(f.path) &&
      typeof f.content === "string" &&
      f.content.trim().length > 0 &&
      !isNeverSendLocalFile(f.path, f.content)
  );

  const byDepthAndPath = (a: { path: string }, b: { path: string }) =>
    a.path.split("/").length - b.path.split("/").length || a.path.localeCompare(b.path);

  const readmeFiles = eligible
    .filter((f) => (f.path.split("/").pop() || f.path).toLowerCase().startsWith("readme"))
    .sort(byDepthAndPath);

  const depSources = new Set(repo.dependencies.map((d) => d.source));
  const manifestFiles = eligible
    .filter((f) => {
      const baseLower = (f.path.split("/").pop() || f.path).toLowerCase();
      return MANIFEST_BASENAMES.has(baseLower) || depSources.has(f.path);
    })
    .sort(byDepthAndPath);

  const startHereSet = new Set(
    repo.startHere
      .filter((s) => !(s.path.split("/").pop() || s.path).toLowerCase().startsWith("readme"))
      .map((s) => s.path)
  );
  const entryFiles = eligible
    .filter((f) => {
      const baseLower = (f.path.split("/").pop() || f.path).toLowerCase();
      return startHereSet.has(f.path) || ENTRY_BASENAMES.has(baseLower);
    })
    .sort((a, b) => {
      const aStart = startHereSet.has(a.path) ? 0 : 1;
      const bStart = startHereSet.has(b.path) ? 0 : 1;
      return aStart - bStart || byDepthAndPath(a, b);
    });

  const inDegree = new Map<string, number>();
  for (const link of repo.graphData?.links || []) {
    const target = typeof link.target === "string" ? link.target : link.target.id;
    inDegree.set(target, (inDegree.get(target) || 0) + 1);
  }
  const mostImportedFiles = eligible
    .filter((f) => (inDegree.get(f.path) || 0) > 0)
    .sort(
      (a, b) =>
        (inDegree.get(b.path) || 0) - (inDegree.get(a.path) || 0) || byDepthAndPath(a, b)
    );

  const fallbackFiles = [...eligible].sort((a, b) => {
    const aLow = a.path.split("/").slice(0, -1).some((d) => LOW_PRIORITY_DIRS.has(d.toLowerCase())) ? 1 : 0;
    const bLow = b.path.split("/").slice(0, -1).some((d) => LOW_PRIORITY_DIRS.has(d.toLowerCase())) ? 1 : 0;
    return aLow - bLow || byDepthAndPath(a, b);
  });

  const chosen: Array<{ path: string; content: string }> = [];
  const seen = new Set<string>();
  const addFile = (f: { path: string; content: string }) => {
    if (seen.has(f.path) || chosen.length >= LOCAL_SUMMARY_MAX_FILES) return;
    seen.add(f.path);
    chosen.push({
      path: f.path,
      content: f.content.slice(0, LOCAL_FILE_MAX_CHARS),
    });
  };

  for (const group of [readmeFiles, manifestFiles, entryFiles, mostImportedFiles, fallbackFiles]) {
    for (const f of group) {
      addFile(f);
    }
  }

  const allPaths: string[] = [];
  const pathSeen = new Set<string>();
  for (const f of chosen) {
    if (!pathSeen.has(f.path)) {
      pathSeen.add(f.path);
      allPaths.push(f.path);
    }
  }
  for (const f of repo.files) {
    if (allPaths.length >= LOCAL_SUMMARY_MAX_PATHS) break;
    if (f.type === "blob" && isValidLocalSummaryPath(f.path) && !pathSeen.has(f.path)) {
      pathSeen.add(f.path);
      allPaths.push(f.path);
    }
  }

  return { paths: allPaths, files: chosen };
}

export class LocalSummaryError extends Error {
  status?: number;
  constructor(message: string, status?: number) {
    super(message);
    this.name = "LocalSummaryError";
    this.status = status;
  }
}

export async function generateLocalFolderSummary(
  repo: AnalyzedRepo,
  signal?: AbortSignal
): Promise<{ summary: RepoSummarySection[]; readme: string }> {
  const apiBase = getApiBaseUrl();
  if (!apiBase) {
    throw new LocalSummaryError("Backend is not configured (VITE_API_BASE_URL is missing).");
  }

  const { paths, files } = selectLocalFilesForSummary(repo);
  if (files.length === 0) {
    throw new LocalSummaryError("No readable files are available to summarize.");
  }

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };

  if (import.meta.env.DEV) {
    const devAccessKey = (import.meta.env.VITE_DEV_ACCESS_KEY as string | undefined)?.trim();
    if (devAccessKey) {
      headers["x-access-key"] = devAccessKey;
    }
  }

  const supabaseToken = await getValidSupabaseToken().catch(() => null);
  if (supabaseToken) {
    headers.Authorization = `Bearer ${supabaseToken}`;
  }

  const name = repo.name.trim().slice(0, 100) || "local-folder";

  let res: Response;
  try {
    res = await fetch(`${apiBase}/api/summary/local`, {
      method: "POST",
      signal,
      headers,
      body: JSON.stringify({ name, paths, files }),
    });
  } catch (err) {
    if (signal?.aborted || (err instanceof DOMException && err.name === "AbortError")) {
      throw err;
    }
    throw new LocalSummaryError("Cannot reach the server. Check your connection and try again.");
  }

  if (!res.ok) {
    const body = await res.json().catch(() => null);
    const serverMessage = typeof body?.message === "string" ? body.message.trim() : "";
    if (res.status === 429) {
      throw new LocalSummaryError(
        serverMessage || "Too many summary requests. Try again shortly.",
        429
      );
    }
    if (res.status === 503) {
      throw new LocalSummaryError(
        serverMessage || "Summary is temporarily unavailable. Try again shortly.",
        503
      );
    }
    throw new LocalSummaryError(
      serverMessage || `Summary request failed (${res.status}).`,
      res.status
    );
  }

  const data = (await res.json()) as {
    summary?: RepoSummarySection[];
    readme?: string;
  };
  const summary = Array.isArray(data?.summary) ? data.summary : [];
  const readme = typeof data?.readme === "string" ? data.readme : "";
  if (summary.length === 0) {
    throw new LocalSummaryError("Summary could not be generated. Try again shortly.", 503);
  }
  return { summary, readme };
}
