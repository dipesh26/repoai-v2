import type { OnProgressCallback, ProgressError, ProgressEvent } from "./types";

export const BACKEND_STAGE_LABELS: Record<string, string> = {
  resolving_commit: "Pinning the commit",
  fetching_tree: "Reading the file list",
  downloading_archive: "Downloading the repository",
  parsing_imports: "Finding imports",
  building_graph: "Building the code map",
  describing_files: "Describing files",
  writing_overview: "Writing the summary",
};

export type BackendStreamMessage =
  | { event: "stage"; stage: string; t?: number; commit?: string }
  | {
      event: "progress";
      stage: string;
      done: number;
      total: number;
      t?: number;
      detail?: string;
      truncated?: boolean;
    }
  | { event: "cached"; savedAt: string; t?: number }
  | { event: "repo"; repo: unknown; t?: number }
  | { event: "insights"; insights: unknown; t?: number }
  | { event: "insights_error"; code?: string; message?: string; t?: number }
  | { event: "done"; partial?: boolean; timings?: Record<string, number>; t?: number }
  | { event: "error"; code?: string; message?: string; t?: number };

export interface BackendRateLimitBody {
  error: "busy" | "limit";
  retryAfterS?: number;
}

export function mapBackendRateLimitError(body: BackendRateLimitBody): ProgressEvent {
  const retryText =
    typeof body.retryAfterS === "number" && body.retryAfterS > 0
      ? `Try again in ${body.retryAfterS} s.`
      : "Wait a moment and retry.";
  return {
    stage: "backend_limit",
    status: "failed",
    label: body.error === "busy" ? "RepoAI is busy" : "Limit reached",
    error: {
      title: body.error === "busy" ? "RepoAI is busy" : "Limit reached",
      reason: retryText,
      whatToDo: "",
      httpStatus: 429,
      rawMessage: JSON.stringify(body),
      retryAfterS: body.retryAfterS,
    },
  };
}

export function mapBackendStreamError(code?: string, message?: string): ProgressError {
  switch (code) {
    case "bad_user_key":
      return {
        title: "Invalid API key",
        reason: message || "Your API key was rejected.",
        whatToDo: "",
        code: "bad_user_key",
        rawMessage: message || "bad_user_key",
      };
    case "not_found":
      return {
        title: "Repository not found",
        reason: message || "Check the link, and use a public repository.",
        whatToDo: "",
        httpStatus: 404,
        rawMessage: message || "not_found",
      };
    case "rate_limited":
      return {
        title: "GitHub rate limit reached",
        reason: message || "GitHub rate limit reached. Try again shortly.",
        whatToDo: "",
        httpStatus: 429,
        rawMessage: message || "rate_limited",
      };
    case "empty_repo":
      return {
        title: "Nothing to analyse",
        reason: message || "This repository has no files.",
        whatToDo: "",
        rawMessage: message || "empty_repo",
      };
    case "network":
    case "time_budget":
    case "bad_archive":
      return {
        title: "Analysis failed",
        reason: message || "Could not fetch or read the repository archive.",
        whatToDo: "Retry in a moment.",
        rawMessage: `${code}: ${message || ""}`,
      };
    default:
      return {
        title: "Analysis failed",
        reason: message || "Backend analysis failed.",
        whatToDo: "Retry or check your repository URL.",
        rawMessage: message || code || "internal",
      };
  }
}

export function createBackendProgressMapper(onProgress?: OnProgressCallback) {
  let activeStage: string | null = null;
  let buffer = "";
  const seenStages = new Set<string>();

  const handleMessage = (msg: BackendStreamMessage) => {
    if (msg.event === "stage") {
      if (activeStage && activeStage !== msg.stage) {
        onProgress?.({
          stage: activeStage,
          status: "done",
          label: BACKEND_STAGE_LABELS[activeStage] || activeStage,
          endedAt: Date.now(),
        });
      }
      activeStage = msg.stage;
      seenStages.add(msg.stage);
      onProgress?.({
        stage: msg.stage,
        status: "running",
        label: BACKEND_STAGE_LABELS[msg.stage] || msg.stage,
        detail: msg.commit ? msg.commit.slice(0, 7) : undefined,
        startedAt: Date.now(),
      });
      return;
    }

    if (msg.event === "progress") {
      seenStages.add(msg.stage);
      onProgress?.({
        stage: msg.stage,
        status: "running",
        label: BACKEND_STAGE_LABELS[msg.stage] || msg.stage,
        done: msg.done,
        total: msg.total,
        detail: msg.detail || (msg.total > 0 ? `${msg.done} of ${msg.total}` : undefined),
      });
      return;
    }

    if (msg.event === "cached") {
      const formattedDate = new Date(msg.savedAt).toLocaleString();
      for (const stage of seenStages) {
        onProgress?.({
          stage,
          status: "done",
          label: BACKEND_STAGE_LABELS[stage] || stage,
          detail: `Saved result from ${formattedDate}`,
        });
      }
      if (seenStages.size === 0) {
        onProgress?.({
          stage: "cached",
          status: "done",
          label: "Loaded cached analysis",
          detail: `Saved result from ${formattedDate}`,
        });
      }
      return;
    }

    if (msg.event === "done") {
      if (activeStage) {
        onProgress?.({
          stage: activeStage,
          status: "done",
          label: BACKEND_STAGE_LABELS[activeStage] || activeStage,
          endedAt: Date.now(),
        });
        activeStage = null;
      }
      return;
    }

    if (msg.event === "error") {
      const stage = activeStage || "backend_error";
      onProgress?.({
        stage,
        status: "failed",
        label: BACKEND_STAGE_LABELS[stage] || "Analysis failed",
        error: mapBackendStreamError(msg.code, msg.message),
      });
    }
  };

  const processLine = (rawLine: string, onPayload?: (msg: BackendStreamMessage) => void) => {
    const line = rawLine.trim();
    if (!line) return;
    try {
      const parsed = JSON.parse(line) as BackendStreamMessage;
      handleMessage(parsed);
      onPayload?.(parsed);
    } catch {
      // ignore malformed NDJSON line
    }
  };

  const feedNdjsonChunk = (chunk: string, onPayload?: (msg: BackendStreamMessage) => void) => {
    buffer += chunk;
    const lines = buffer.split("\n");
    buffer = lines.pop() ?? "";
    for (const rawLine of lines) {
      processLine(rawLine, onPayload);
    }
  };

  const flush = (onPayload?: (msg: BackendStreamMessage) => void) => {
    if (buffer.trim()) {
      processLine(buffer, onPayload);
    }
    buffer = "";
  };

  return {
    handleMessage,
    feedNdjsonChunk,
    flush,
  };
}
