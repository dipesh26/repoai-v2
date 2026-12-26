import { USE_BACKEND_AI_PROXY } from "@/config";
import type { OnProgressCallback, ProgressEvent } from "./types";

export const BACKEND_STAGE_LABELS: Record<string, string> = {
  resolving_commit: "Pinning the commit",
  fetching_tree: "Reading the file list",
  downloading_archive: "Downloading the repository",
  parsing_imports: "Finding imports",
  building_graph: "Building the code map",
  describing_files: "Describing files",
  writing_overview: "Writing the overview",
};

export type BackendStreamMessage =
  | { event: "stage"; stage: string; t?: number }
  | { event: "progress"; stage: string; done: number; total: number; t?: number }
  | { event: "cached"; savedAt: string }
  | { event: "repo"; repo: unknown }
  | { event: "insights"; insights: unknown }
  | { event: "done"; partial?: boolean; timings?: Record<string, number> }
  | { event: "error"; code?: string; message?: string };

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

export function createBackendProgressMapper(onProgress?: OnProgressCallback) {
  let activeStage: string | null = null;
  const seenStages = new Set<string>();

  const handleMessage = (msg: BackendStreamMessage) => {
    if (!USE_BACKEND_AI_PROXY) return;

    if (msg.event === "stage") {
      if (activeStage && activeStage !== msg.stage) {
        onProgress?.({
          stage: activeStage,
          status: "done",
          label: BACKEND_STAGE_LABELS[activeStage] || activeStage,
          endedAt: msg.t ?? Date.now(),
        });
      }
      activeStage = msg.stage;
      seenStages.add(msg.stage);
      onProgress?.({
        stage: msg.stage,
        status: "running",
        label: BACKEND_STAGE_LABELS[msg.stage] || msg.stage,
        startedAt: msg.t ?? Date.now(),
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
        detail: msg.total > 0 ? `${msg.done} of ${msg.total}` : undefined,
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
        error: {
          reason: msg.message || "Backend analysis failed.",
          whatToDo: "Retry or check your repository URL.",
        },
      });
    }
  };

  const feedNdjsonChunk = (chunk: string, onPayload?: (msg: BackendStreamMessage) => void) => {
    for (const rawLine of chunk.split("\n")) {
      const line = rawLine.trim();
      if (!line) continue;
      try {
        const parsed = JSON.parse(line) as BackendStreamMessage;
        handleMessage(parsed);
        onPayload?.(parsed);
      } catch {
        // ignore incomplete/malformed NDJSON line
      }
    }
  };

  return {
    handleMessage,
    feedNdjsonChunk,
  };
}
