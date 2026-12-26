import type { OnProgressCallback, ProgressEvent } from "./types";

export interface ProgressReporter {
  startedAt: number;
  report: (event: ProgressEvent) => void;
  getSnapshot: () => ProgressEvent[];
  getTotalDurationMs: () => number;
}

export function createProgressReporter(onProgress?: OnProgressCallback): ProgressReporter {
  const startedAt = Date.now();
  const order: string[] = [];
  const map = new Map<string, ProgressEvent>();

  const report = (incoming: ProgressEvent) => {
    const now = Date.now();
    const prev = map.get(incoming.stage);
    if (!prev) {
      order.push(incoming.stage);
    }

    const next: ProgressEvent = {
      ...prev,
      ...incoming,
      startedAt:
        incoming.startedAt ??
        prev?.startedAt ??
        (incoming.status === "running" ? now : undefined),
      endedAt:
        incoming.endedAt ??
        (incoming.status === "done" ||
        incoming.status === "failed" ||
        incoming.status === "skipped"
          ? now
          : undefined),
    };

    map.set(incoming.stage, next);
    onProgress?.(next);
  };

  const getSnapshot = (): ProgressEvent[] =>
    order.map((stage) => map.get(stage)!).filter(Boolean);

  const getTotalDurationMs = (): number => Math.max(0, Date.now() - startedAt);

  return {
    startedAt,
    report,
    getSnapshot,
    getTotalDurationMs,
  };
}
