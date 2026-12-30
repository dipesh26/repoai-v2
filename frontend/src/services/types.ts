export type ProgressStatus = "waiting" | "running" | "done" | "failed" | "skipped";

export interface ProgressError {
  title?: string;
  reason: string;
  whatToDo: string;
  code?: string;
  httpStatus?: number;
  rawMessage?: string;
  resetAtMs?: number;
  retryAfterS?: number;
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
