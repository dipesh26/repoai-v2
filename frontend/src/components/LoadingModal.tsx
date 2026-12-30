import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import {
  AlertCircle,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  Folder,
  Github,
} from "lucide-react";
import type { ProgressEvent } from "@/services/types";

interface LoadingModalProps {
  isOpen: boolean;
  target?: string;
  isFolder?: boolean;
  startedAt: number | null;
  currentStep: ProgressEvent | null;
  totalStages?: number;
  completedStages?: number;
  isCompleting?: boolean;
  onCancel?: () => void;
  onRetry?: () => void;
  onCloseError?: () => void;
  onOpenSettings?: () => void;
}

function formatTargetName(raw?: string): string {
  if (!raw) return "repository";
  const cleaned = raw
    .trim()
    .replace(/^https?:\/\/(www\.)?github\.com\//i, "")
    .replace(/\.git$/i, "")
    .replace(/\/+$/, "");
  return cleaned || "repository";
}

function truncateMiddle(text: string, maxLen = 26): string {
  if (text.length <= maxLen) return text;
  const keep = Math.max(6, Math.floor((maxLen - 3) / 2));
  return `${text.slice(0, keep)}...${text.slice(text.length - keep)}`;
}

function formatCountdown(remainingSec: number): string {
  if (remainingSec <= 0) return "0 s";
  const mins = Math.floor(remainingSec / 60);
  const secs = remainingSec % 60;
  if (mins > 0) return `${mins} min ${secs} s`;
  return `${secs} s`;
}

export const LoadingModal = ({
  isOpen,
  target,
  isFolder = false,
  startedAt,
  currentStep,
  isCompleting = false,
  onCancel,
  onRetry,
  onCloseError,
  onOpenSettings,
}: LoadingModalProps) => {
  const prefersReducedMotion = useReducedMotion();
  const cancelBtnRef = useRef<HTMLButtonElement>(null);
  const closeBtnRef = useRef<HTMLButtonElement>(null);

  const [elapsedSec, setElapsedSec] = useState(0);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [copiedDetails, setCopiedDetails] = useState(false);
  const [countdownSec, setCountdownSec] = useState<number | null>(null);
  const failureOpenedAtRef = useRef<number | null>(null);

  const isFailed = currentStep?.status === "failed";

  useEffect(() => {
    if (!isOpen || !isFailed) {
      setDetailsOpen(false);
      setCopiedDetails(false);
      failureOpenedAtRef.current = null;
    } else if (failureOpenedAtRef.current === null) {
      failureOpenedAtRef.current = Date.now();
    }
  }, [isOpen, isFailed]);

  useEffect(() => {
    if (!isOpen || !startedAt || isFailed || isCompleting) {
      if (!isOpen) setElapsedSec(0);
      return;
    }
    const update = () => {
      const now = Date.now();
      setNowMs(now);
      setElapsedSec(Math.max(0, Math.floor((now - startedAt) / 1000)));
    };
    update();
    const timer = window.setInterval(update, 1000);
    return () => window.clearInterval(timer);
  }, [isOpen, startedAt, isFailed, isCompleting]);

  useEffect(() => {
    if (!isOpen || !isFailed || !currentStep?.error) {
      setCountdownSec(null);
      return;
    }
    const { resetAtMs, retryAfterS } = currentStep.error;
    let targetMs: number | null = null;
    if (typeof resetAtMs === "number" && resetAtMs > 0) {
      targetMs = resetAtMs;
    } else if (typeof retryAfterS === "number" && retryAfterS > 0) {
      const base = failureOpenedAtRef.current ?? Date.now();
      targetMs = base + retryAfterS * 1000;
    }

    if (!targetMs) {
      setCountdownSec(null);
      return;
    }

    const tick = () => {
      const rem = Math.max(0, Math.ceil((targetMs! - Date.now()) / 1000));
      setCountdownSec(rem);
    };
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [isOpen, isFailed, currentStep]);

  useEffect(() => {
    if (!isOpen) return;
    const focusTimer = window.setTimeout(() => {
      if (isFailed) {
        closeBtnRef.current?.focus();
      } else {
        cancelBtnRef.current?.focus();
      }
    }, 15);
    return () => window.clearTimeout(focusTimer);
  }, [isOpen, isFailed]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        if (isFailed) {
          onCloseError?.();
        } else {
          onCancel?.();
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, isFailed, onCancel, onCloseError]);

  const targetDisplay = truncateMiddle(formatTargetName(target), 26);

  const hasCount =
    currentStep &&
    typeof currentStep.done === "number" &&
    typeof currentStep.total === "number" &&
    currentStep.total > 0;

  const stepDetailText = currentStep
    ? hasCount
      ? `${currentStep.done} of ${currentStep.total}`
      : currentStep.detail
    : undefined;

  const stepStartMs = currentStep?.startedAt ?? startedAt;
  const stepElapsedSec = stepStartMs ? Math.max(0, Math.floor((nowMs - stepStartMs) / 1000)) : 0;

  const errorObj = currentStep?.error;
  const errorTitle = errorObj?.title || "Analysis failed";
  const errorReason = errorObj?.reason || "Analysis could not be completed.";
  const errorWhatToDo = errorObj?.whatToDo || "";

  const countdownActive = countdownSec !== null && countdownSec > 0;
  const countdownEnded = countdownSec === 0;

  const technicalDetailsText = [
    `Step: ${currentStep?.label || currentStep?.stage || "Unknown"}`,
    typeof errorObj?.httpStatus === "number" ? `HTTP status: ${errorObj.httpStatus}` : null,
    `Message: ${errorObj?.rawMessage || errorReason}`,
  ]
    .filter(Boolean)
    .join("\n");

  const handleCopyDetails = () => {
    navigator.clipboard.writeText(technicalDetailsText);
    setCopiedDetails(true);
    window.setTimeout(() => setCopiedDetails(false), 1600);
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-black/35 backdrop-blur-[6px] p-4 pb-[max(1rem,env(safe-area-inset-bottom))]"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.15 }}
        >
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-labelledby="loading-modal-title"
            initial={
              prefersReducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.97 }
            }
            animate={
              prefersReducedMotion ? { opacity: 1 } : { opacity: 1, scale: 1 }
            }
            exit={
              prefersReducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.98 }
            }
            transition={{ duration: 0.18, ease: "easeOut" }}
            className={`w-[min(92vw,380px)] rounded-2xl bg-[#fcfcfd] dark:bg-[#202024] border border-zinc-900/[0.08] dark:border-white/[0.09] shadow-[0_20px_48px_-12px_rgba(0,0,0,0.2),0_4px_14px_-4px_rgba(0,0,0,0.07),inset_0_1px_0_rgba(255,255,255,0.8)] dark:shadow-[0_24px_56px_-12px_rgba(0,0,0,0.65),0_4px_16px_-4px_rgba(0,0,0,0.4),inset_0_1px_0_rgba(255,255,255,0.06)] p-5 sm:p-6 ${
              detailsOpen ? "max-h-[calc(100dvh-2rem)] overflow-y-auto" : ""
            }`}
          >
            {/* Clean 1-line Header */}
            <div className="flex items-center justify-between gap-3">
              <div
                id="loading-modal-title"
                title={formatTargetName(target)}
                className="flex items-center gap-2 min-w-0"
              >
                {isFolder ? (
                  <Folder size={15} className="text-zinc-400 dark:text-zinc-500 shrink-0" />
                ) : (
                  <Github size={15} className="text-zinc-400 dark:text-zinc-500 shrink-0" />
                )}
                <span className="text-[15px] font-semibold tracking-[-0.01em] text-zinc-900 dark:text-[#ececf1] truncate">
                  Analysing{" "}
                  <span className="font-mono text-[14px]">{targetDisplay}</span>
                </span>
              </div>

              <span className="text-xs font-mono text-zinc-400 dark:text-zinc-500 shrink-0 tabular-nums">
                {elapsedSec} s
              </span>
            </div>

            {/* Body: Running vs Failure Crossfade */}
            <AnimatePresence mode="wait" initial={false}>
              {isFailed ? (
                <motion.div
                  key="failure-view"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.15 }}
                  className="mt-4 space-y-3.5"
                  aria-live="polite"
                >
                  <div className="flex items-start gap-3">
                    <div className="w-9 h-9 rounded-full bg-red-500/10 border border-red-500/20 flex items-center justify-center shrink-0 mt-0.5">
                      <AlertCircle size={16} className="text-red-600 dark:text-red-400" />
                    </div>
                    <div className="min-w-0 space-y-1">
                      <h3 className="text-sm font-semibold text-zinc-900 dark:text-[#ececf1]">
                        {errorTitle}
                      </h3>
                      <p className="text-xs text-zinc-600 dark:text-zinc-300 leading-relaxed break-words">
                        {errorReason}
                        {countdownActive && (
                          <span className="font-mono tabular-nums text-zinc-800 dark:text-zinc-200">
                            {" "}
                            (in {formatCountdown(countdownSec!)})
                          </span>
                        )}
                      </p>
                      {errorWhatToDo && (
                        <p className="text-xs text-zinc-500 dark:text-zinc-400 leading-relaxed break-words">
                          {errorWhatToDo}
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Collapsible Details Row */}
                  <div className="rounded-xl bg-zinc-900/[0.03] dark:bg-white/[0.03] border border-zinc-900/[0.06] dark:border-white/[0.06] overflow-hidden">
                    <div className="flex items-center justify-between px-3 py-1.5">
                      <button
                        type="button"
                        onClick={() => setDetailsOpen((prev) => !prev)}
                        className="inline-flex items-center gap-1.5 min-h-[32px] text-[11px] font-medium text-zinc-600 dark:text-zinc-300 hover:text-zinc-900 dark:hover:text-white transition-colors"
                      >
                        {detailsOpen ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
                        <span>Details</span>
                      </button>

                      {detailsOpen && (
                        <button
                          type="button"
                          onClick={handleCopyDetails}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium text-zinc-600 dark:text-zinc-300 hover:bg-zinc-900/[0.06] dark:hover:bg-white/[0.08] transition-colors"
                        >
                          {copiedDetails ? (
                            <>
                              <Check size={11} className="text-emerald-600 dark:text-emerald-400" />
                              <span>Copied</span>
                            </>
                          ) : (
                            <>
                              <Copy size={11} />
                              <span>Copy</span>
                            </>
                          )}
                        </button>
                      )}
                    </div>

                    {detailsOpen && (
                      <pre className="px-3 pb-2.5 pt-1 text-[11px] font-mono text-zinc-600 dark:text-zinc-400 whitespace-pre-wrap break-words border-t border-zinc-900/[0.06] dark:border-white/[0.06]">
                        {technicalDetailsText}
                      </pre>
                    )}
                  </div>

                  {/* Failure Actions */}
                  <div className="flex items-center justify-end gap-2 pt-0.5">
                    {onCloseError && (
                      <button
                        ref={closeBtnRef}
                        type="button"
                        onClick={onCloseError}
                        className="min-h-[44px] min-w-[44px] px-3.5 rounded-xl text-xs font-medium text-zinc-600 dark:text-zinc-300 hover:bg-zinc-900/[0.05] dark:hover:bg-white/[0.06] active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/50 transition-all"
                      >
                        Close
                      </button>
                    )}
                    {currentStep?.error?.code === "bad_user_key" && onOpenSettings ? (
                      <button
                        type="button"
                        onClick={onOpenSettings}
                        className="min-h-[44px] min-w-[44px] px-4 rounded-xl text-xs font-semibold bg-blue-600 hover:bg-blue-500 text-white active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/60 transition-all"
                      >
                        Open Settings
                      </button>
                    ) : (
                      onRetry && (
                        <button
                          type="button"
                          onClick={onRetry}
                          className="min-h-[44px] min-w-[44px] px-4 rounded-xl text-xs font-semibold bg-blue-600 hover:bg-blue-500 text-white active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/60 transition-all tabular-nums"
                        >
                          {countdownActive
                            ? `Retry (${formatCountdown(countdownSec!)})`
                            : countdownEnded
                            ? "Retry now"
                            : "Retry"}
                        </button>
                      )
                    )}
                  </div>
                </motion.div>
              ) : (
                <motion.div
                  key="running-view"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.15 }}
                  className="mt-4 space-y-4"
                >
                  {/* Unboxed Single Rolling Status Line */}
                  <div className="flex items-center gap-2.5 h-7 overflow-hidden" aria-live="polite">
                    {/* Custom 16px SVG Ring Spinner / Completion Check Morph */}
                    <div className="relative w-5 h-5 flex items-center justify-center shrink-0">
                      <AnimatePresence mode="wait" initial={false}>
                        {isCompleting ? (
                          <motion.div
                            key="check"
                            initial={
                              prefersReducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.7 }
                            }
                            animate={
                              prefersReducedMotion ? { opacity: 1 } : { opacity: 1, scale: 1 }
                            }
                            transition={{ duration: 0.2, ease: "easeOut" }}
                            className="w-4 h-4 rounded-full bg-blue-600 dark:bg-blue-500 text-white flex items-center justify-center"
                          >
                            <Check size={10} strokeWidth={2.8} />
                          </motion.div>
                        ) : (
                          <motion.svg
                            key="spinner"
                            viewBox="0 0 24 24"
                            className={`w-4 h-4 ${
                              prefersReducedMotion ? "animate-pulse" : "animate-spin"
                            }`}
                            style={{ animationDuration: prefersReducedMotion ? "2.4s" : "0.9s" }}
                          >
                            <circle
                              cx="12"
                              cy="12"
                              r="9"
                              fill="none"
                              stroke="currentColor"
                              strokeWidth="2.4"
                              className="text-zinc-200 dark:text-zinc-700"
                            />
                            <path
                              d="M12 3a9 9 0 0 1 9 9"
                              fill="none"
                              stroke="currentColor"
                              strokeWidth="2.6"
                              strokeLinecap="round"
                              className="text-blue-600 dark:text-blue-500"
                            />
                          </motion.svg>
                        )}
                      </AnimatePresence>
                    </div>

                    {/* Rolling Step Label + Muted Detail */}
                    <div className="relative flex-1 h-6 overflow-hidden flex items-center min-w-0">
                      <AnimatePresence mode="popLayout" initial={false}>
                        {currentStep && (
                          <motion.div
                            key={currentStep.stage}
                            initial={
                              prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 10 }
                            }
                            animate={
                              prefersReducedMotion ? { opacity: 1 } : { opacity: 1, y: 0 }
                            }
                            exit={
                              prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: -10 }
                            }
                            transition={{ duration: 0.2, ease: "easeOut" }}
                            className="w-full flex items-center gap-2 min-w-0"
                          >
                            <span className="text-[13px] font-medium text-zinc-800 dark:text-[#ececf1] truncate">
                              {currentStep.label}
                            </span>
                            {stepDetailText && (
                              <AnimatePresence mode="popLayout" initial={false}>
                                <motion.span
                                  key={stepDetailText}
                                  initial={{ opacity: 0 }}
                                  animate={{ opacity: 1 }}
                                  exit={{ opacity: 0 }}
                                  transition={{ duration: 0.12 }}
                                  className="text-[13px] text-zinc-500 dark:text-zinc-400 truncate tabular-nums shrink-0"
                                >
                                  {stepDetailText}
                                </motion.span>
                              </AnimatePresence>
                            )}
                            <span className="ml-auto text-xs font-mono text-zinc-400 dark:text-zinc-500 tabular-nums shrink-0">
                              {stepElapsedSec} s
                            </span>
                          </motion.div>
                        )}
                      </AnimatePresence>
                    </div>
                  </div>

                  {/* Quiet Footer Cancel */}
                  {onCancel && (
                    <div className="flex items-center justify-end pt-1 border-t border-zinc-900/[0.06] dark:border-white/[0.06]">
                      <button
                        ref={cancelBtnRef}
                        type="button"
                        onClick={onCancel}
                        className="min-h-[44px] min-w-[44px] px-3 rounded-xl text-xs font-medium text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-900/[0.04] dark:hover:bg-white/[0.06] active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/50 transition-all"
                      >
                        Cancel
                      </button>
                    </div>
                  )}
                </motion.div>
              )}
            </AnimatePresence>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
