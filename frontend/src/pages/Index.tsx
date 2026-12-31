import { useState, useEffect, useRef } from "react";
import { ArrowRight, GitBranch, Sparkles } from "lucide-react";
import { SEO } from "@/components/SEO";
import { GlobalBackground } from "@/components/GlobalBackground";
import { FloatingNavbar } from "@/components/FloatingNavbar";
import { HeroSection } from "@/components/HeroSection";
import { AIConfigContainer } from "@/components/AIConfigContainer";
import { LoadingModal } from "@/components/LoadingModal";
import { WorkflowSection } from "@/components/WorkflowSection";
import { AboutSection } from "@/components/AboutSection";
import { Footer } from "@/components/Footer";
import { WorkspaceLayout } from "@/components/workspace/WorkspaceLayout";
import { CommandPalette } from "@/components/workspace/CommandPalette";
import { SettingsModal } from "@/components/workspace/SettingsModal";
import { HelpShortcutsModal } from "@/components/HelpShortcutsModal";
import { useTheme } from "@/hooks/useTheme";
import { useAuth } from "@/hooks/useAuth";
import { useWorkspaceStore, ArtifactTabId } from "@/hooks/useWorkspaceStore";
import { analyzeGitHubRepo, analyzeLocalFiles, AnalysisStageError } from "@/lib/repoAnalyzer";
import { generateLocalFolderSummary, LocalSummaryError } from "@/lib/aiClient";
import type { ProgressEvent } from "@/services/types";
import { toast } from "sonner";

const Index = () => {
  const { theme, setTheme } = useTheme();
  const { user } = useAuth();
  const {
    sessions,
    activeSession,
    setActiveSessionId,
    openRepoSession,
    updateSessionRepo,
    setActiveArtifact,
    addMessage,
    updateMessage,
    toggleTechDebtResolved,
    togglePinSession,
    deleteSession,
  } = useWorkspaceStore(user);

  const [viewMode, setViewMode] = useState<"landing" | "workspace">("landing");

  useEffect(() => {
    if (viewMode === "workspace" && sessions.length === 0) {
      setViewMode("landing");
    }
  }, [viewMode, sessions.length]);
  const [isLoading, setIsLoading] = useState(false);
  const [loadingTarget, setLoadingTarget] = useState("");
  const [loadingIsFolder, setLoadingIsFolder] = useState(false);
  const [loadingStartedAt, setLoadingStartedAt] = useState<number | null>(null);
  const [currentProgressStep, setCurrentProgressStep] = useState<ProgressEvent | null>(null);
  const [loadingTotalStages, setLoadingTotalStages] = useState<number | undefined>(undefined);
  const [loadingCompletedStages, setLoadingCompletedStages] = useState(0);
  const [isCompleting, setIsCompleting] = useState(false);
  const [cmdOpen, setCmdOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "?" || e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return;
      }
      e.preventDefault();
      setHelpOpen((prev) => !prev);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);
  const [externalPrompt, setExternalPrompt] = useState<{
    file?: string;
    message: string;
    autoSend: boolean;
  } | null>(null);

  const analyzeAbortRef = useRef<AbortController | null>(null);
  const loadingDelayTimerRef = useRef<number | null>(null);
  const lastAnalyzeArgsRef = useRef<{
    feature: string;
    input: string;
    files?: FileList | null;
  } | null>(null);

  const clearLoadingDelayTimer = () => {
    if (loadingDelayTimerRef.current !== null) {
      window.clearTimeout(loadingDelayTimerRef.current);
      loadingDelayTimerRef.current = null;
    }
  };

  const handleCancelAnalyze = () => {
    clearLoadingDelayTimer();
    analyzeAbortRef.current?.abort();
    analyzeAbortRef.current = null;
    setIsLoading(false);
    setIsCompleting(false);
    setCurrentProgressStep(null);
    setLoadingStartedAt(null);
    toast.info("Analysis cancelled");
  };

  const handleCloseErrorModal = () => {
    clearLoadingDelayTimer();
    setIsLoading(false);
    setIsCompleting(false);
    setCurrentProgressStep(null);
    setLoadingStartedAt(null);
  };

  const handleAnalyze = async (feature: string, input: string, files?: FileList | null) => {
    const targetTab = (["summarize", "visualize", "readme", "setup", "techdebt"].includes(feature)
      ? feature
      : "summarize") as ArtifactTabId;

    clearLoadingDelayTimer();
    analyzeAbortRef.current?.abort();
    const controller = new AbortController();
    analyzeAbortRef.current = controller;
    lastAnalyzeArgsRef.current = { feature, input, files };

    const isFolder = Boolean(files && files.length > 0);
    const displayTarget = isFolder
      ? files![0]?.webkitRelativePath?.split("/")[0] || input || "local-folder"
      : input;
    const startedAt = Date.now();
    const completedSet = new Set<string>();

    setLoadingTarget(displayTarget);
    setLoadingIsFolder(isFolder);
    setLoadingTotalStages(isFolder ? 5 : 8);
    setLoadingCompletedStages(0);
    setIsCompleting(false);
    setLoadingStartedAt(startedAt);
    setCurrentProgressStep(null);
    setIsLoading(false);

    // Do not show the modal at all if the whole analysis finishes in under 400 ms.
    loadingDelayTimerRef.current = window.setTimeout(() => {
      if (analyzeAbortRef.current === controller && !controller.signal.aborted) {
        setIsLoading(true);
      }
    }, 400);

    const handleProgress = (ev: ProgressEvent) => {
      if (controller.signal.aborted) return;
      if (ev.status === "done" || ev.status === "skipped") {
        completedSet.add(ev.stage);
        setLoadingCompletedStages(completedSet.size);
      }
      if (ev.status === "skipped") return;
      setCurrentProgressStep(ev);
    };

    let openedSessionId: string | null = null;
    let pendingRepo: AnalyzedRepo | null = null;
    let summaryWaitTimer: number | null = null;
    const clearSummaryWaitTimer = () => {
      if (summaryWaitTimer !== null) {
        window.clearTimeout(summaryWaitTimer);
        summaryWaitTimer = null;
      }
    };

    const openWorkspaceWithRepo = (readyRepo: AnalyzedRepo) => {
      if (controller.signal.aborted || openedSessionId) return;
      clearSummaryWaitTimer();
      clearLoadingDelayTimer();
      setIsCompleting(true);
      const createdId = openRepoSession(readyRepo, targetTab);
      setIsLoading(false);
      setIsCompleting(false);
      setCurrentProgressStep(null);
      setLoadingStartedAt(null);
      if (!createdId) return;
      openedSessionId = createdId;
      setViewMode("workspace");
      toast.success(`Indexed ${readyRepo.fullName} (${readyRepo.totalFiles} files)`);
    };

    try {
      let repo: AnalyzedRepo;
      if (isFolder) {
        const localRepo = await analyzeLocalFiles(files!, handleProgress);
        if (controller.signal.aborted) {
          clearSummaryWaitTimer();
          return;
        }
        setCurrentProgressStep({
          stage: "writing_overview",
          status: "running",
          label: "Writing the summary",
        });

        const summaryController = new AbortController();
        const onModalCancel = () => summaryController.abort();
        controller.signal.addEventListener("abort", onModalCancel, { once: true });

        const readmeEvidence =
          localRepo.files.find((f) => f.name.toLowerCase() === "readme.md")?.path ||
          localRepo.files[0]?.path ||
          "repository";

        const summaryPromise = generateLocalFolderSummary(localRepo, summaryController.signal)
          .then((result) => {
            const nextInsights = {
              ...(localRepo.insights || { claims: [], folderDescriptions: {}, modelLabel: "" }),
              summary: result.summary,
              claims: result.summary.map((s) => ({
                text: `${s.title}: ${s.items.join(" ")}`,
                evidence: readmeEvidence,
              })),
              modelLabel: "",
              ...((!localRepo.hasReadme || result.readmeIsShort) && result.readme
                ? { generatedReadme: result.readme }
                : {}),
            };
            if (openedSessionId) {
              updateSessionRepo(openedSessionId, (prev) => ({
                ...prev,
                insights: nextInsights,
                insightsError: undefined,
                insightsErrorCode: undefined,
              }));
              return localRepo;
            }
            return {
              ...localRepo,
              insights: nextInsights,
              insightsError: undefined,
              insightsErrorCode: undefined,
            };
          })
          .catch((err) => {
            if (controller.signal.aborted || (err instanceof DOMException && err.name === "AbortError")) {
              throw err;
            }
            const code = err instanceof LocalSummaryError ? err.code : undefined;
            const message =
              err instanceof Error && err.message
                ? err.message
                : "Summary could not be generated. Try again shortly.";
            if (openedSessionId) {
              updateSessionRepo(openedSessionId, (prev) => ({
                ...prev,
                insightsError: message,
                insightsErrorCode: code,
              }));
              return localRepo;
            }
            return { ...localRepo, insightsError: message, insightsErrorCode: code };
          });

        const timedOutRepo = await new Promise<AnalyzedRepo | null>((resolve, reject) => {
          summaryWaitTimer = window.setTimeout(() => {
            controller.signal.removeEventListener("abort", onModalCancel);
            resolve(null);
          }, 60_000);

          const onAbortWait = () => {
            clearSummaryWaitTimer();
            reject(new DOMException("Aborted", "AbortError"));
          };
          controller.signal.addEventListener("abort", onAbortWait, { once: true });

          summaryPromise
            .then((resolvedRepo) => {
              clearSummaryWaitTimer();
              controller.signal.removeEventListener("abort", onAbortWait);
              controller.signal.removeEventListener("abort", onModalCancel);
              resolve(resolvedRepo);
            })
            .catch((err) => {
              clearSummaryWaitTimer();
              controller.signal.removeEventListener("abort", onAbortWait);
              controller.signal.removeEventListener("abort", onModalCancel);
              reject(err);
            });
        });

        repo = timedOutRepo ?? localRepo;
        openWorkspaceWithRepo(repo);
      } else {
        repo = await analyzeGitHubRepo(input, controller.signal, handleProgress, {
          onRepoReady: (readyRepo) => {
            if (controller.signal.aborted) return;
            pendingRepo = readyRepo;
            setCurrentProgressStep({
              stage: "writing_overview",
              status: "running",
              label: "Writing the summary",
            });
            summaryWaitTimer = window.setTimeout(() => {
              if (pendingRepo && !openedSessionId && !controller.signal.aborted) {
                openWorkspaceWithRepo(pendingRepo);
              }
            }, 60_000);
          },
          onInsights: (insights) => {
            if (controller.signal.aborted) return;
            if (openedSessionId) {
              updateSessionRepo(openedSessionId, (prev) => ({
                ...prev,
                insights,
                insightsError: undefined,
                insightsErrorCode: undefined,
              }));
            } else if (pendingRepo) {
              pendingRepo = {
                ...pendingRepo,
                insights,
                insightsError: undefined,
                insightsErrorCode: undefined,
              };
              openWorkspaceWithRepo(pendingRepo);
            }
          },
          onInsightsError: (message, code) => {
            if (controller.signal.aborted) return;
            if (openedSessionId) {
              updateSessionRepo(openedSessionId, (prev) => ({
                ...prev,
                insightsError: message,
                insightsErrorCode: code,
              }));
            } else if (pendingRepo) {
              pendingRepo = {
                ...pendingRepo,
                insightsError: message,
                insightsErrorCode: code,
              };
              openWorkspaceWithRepo(pendingRepo);
            }
          },
        });
      }

      clearSummaryWaitTimer();
      if (controller.signal.aborted) return;
      if (openedSessionId) {
        updateSessionRepo(openedSessionId, (prev) => ({
          ...prev,
          analysisSteps: repo.analysisSteps,
          analysisDurationMs: repo.analysisDurationMs,
        }));
      } else {
        openWorkspaceWithRepo(repo);
      }
      analyzeAbortRef.current = null;
    } catch (err) {
      clearSummaryWaitTimer();
      clearLoadingDelayTimer();
      setIsCompleting(false);
      if (controller.signal.aborted || (err instanceof DOMException && err.name === "AbortError")) {
        return;
      }
      if (openedSessionId) {
        updateSessionRepo(openedSessionId, (prev) => ({
          ...prev,
          insightsError: prev.insightsError || "AI overview unavailable",
        }));
        analyzeAbortRef.current = null;
        return;
      }
      if (err instanceof AnalysisStageError) {
        setCurrentProgressStep({
          stage: err.stage,
          status: "failed",
          label: err.label,
          error: err.progressError,
        });
      } else {
        setCurrentProgressStep({
          stage: "error",
          status: "failed",
          label: "Analysis failed",
          error: {
            title: "Analysis failed",
            reason: err instanceof Error ? err.message : "Failed to analyze repository.",
            whatToDo: "Check the repository URL or your connection and retry.",
            rawMessage: err instanceof Error ? err.message : "Unknown error",
          },
        });
      }
      setIsLoading(true);
      analyzeAbortRef.current = null;
    }
  };

  // Development-only design preview (?loadingPreview=running|rate-limit|network|not-found|busy|empty)
  useEffect(() => {
    if (!import.meta.env.DEV) return;
    const param = new URLSearchParams(window.location.search).get("loadingPreview");
    if (!param) return;

    setLoadingTarget("https://github.com/facebook/react");
    setLoadingIsFolder(false);
    setLoadingStartedAt(Date.now() - 12000);
    setLoadingTotalStages(8);
    setLoadingCompletedStages(4);
    setIsCompleting(false);

    if (param === "running") {
      setCurrentProgressStep({
        stage: "source_files",
        status: "running",
        label: "Reading source files",
        done: 6,
        total: 10,
        detail: "6 of 10",
      });
      setIsLoading(true);
    } else if (param === "rate-limit") {
      const resetAtMs = Date.now() + 760000;
      const timeStr = new Date(resetAtMs).toLocaleTimeString([], {
        hour: "2-digit",
        minute: "2-digit",
      });
      setCurrentProgressStep({
        stage: "file_tree",
        status: "failed",
        label: "Reading the file list",
        error: {
          title: "GitHub limit reached",
          reason: `Try again at ${timeStr}.`,
          whatToDo: "Or upload a local folder instead.",
          httpStatus: 403,
          rawMessage: "API rate limit exceeded for unauthenticated requests.",
          resetAtMs,
        },
      });
      setIsLoading(true);
    } else if (param === "network") {
      setCurrentProgressStep({
        stage: "repo_info",
        status: "failed",
        label: "Reading repository info",
        error: {
          title: "No connection",
          reason: "Check your internet and try again.",
          whatToDo: "",
          rawMessage: "TypeError: Failed to fetch",
        },
      });
      setIsLoading(true);
    } else if (param === "not-found") {
      setCurrentProgressStep({
        stage: "repo_info",
        status: "failed",
        label: "Reading repository info",
        error: {
          title: "Repository not found",
          reason: "Check the link, and use a public repository.",
          whatToDo: "",
          httpStatus: 404,
          rawMessage: "GET /repos/facebook/react returned 404",
        },
      });
      setIsLoading(true);
    } else if (param === "busy") {
      setCurrentProgressStep({
        stage: "backend_limit",
        status: "failed",
        label: "RepoAI is busy",
        error: {
          title: "RepoAI is busy",
          reason: "Try again in 45 s.",
          whatToDo: "",
          httpStatus: 429,
          rawMessage: '{"error":"busy","retryAfterS":45}',
          retryAfterS: 45,
        },
      });
      setIsLoading(true);
    } else if (param === "empty") {
      setCurrentProgressStep({
        stage: "file_tree",
        status: "failed",
        label: "Reading the file list",
        error: {
          title: "Nothing to analyse",
          reason: "This repository has no files.",
          whatToDo: "",
          rawMessage: "Recursive tree returned 0 blob entries",
        },
      });
      setIsLoading(true);
    }
  }, []);

  const handleRetryAnalyze = () => {
    const last = lastAnalyzeArgsRef.current;
    if (!last) return;
    void handleAnalyze(last.feature, last.input, last.files);
  };

  const handleTriggerFilePrompt = (filePath: string, action: "explain" | "fix" | "chat" = "explain") => {
    let message = "";
    let autoSend = true;
    if (action === "explain") {
      message = `Explain the architecture, exports, and responsibilities of ${filePath}.`;
    } else if (action === "fix") {
      message = `Audit ${filePath} for bugs, edge cases, and code quality improvements.`;
    } else {
      message = "";
      autoSend = false;
    }
    setExternalPrompt({ file: filePath, message, autoSend });
  };

  return (
    <>
      <SEO title="RepoAI — Understand any codebase, instantly" description="Analyze repositories, generate docs, and chat with your code using AI." />

      {viewMode === "workspace" && activeSession ? (
        <WorkspaceLayout
          sessions={sessions}
          activeSession={activeSession}
          theme={theme}
          onSetTheme={setTheme}
          onSelectSession={(id) => setActiveSessionId(id)}
          onDeleteSession={deleteSession}
          onTogglePin={togglePinSession}
          onSetArtifactTab={setActiveArtifact}
          onAddMessage={addMessage}
          onUpdateMessage={updateMessage}
          onUpdateRepo={updateSessionRepo}
          onToggleTechDebt={toggleTechDebtResolved}
          onNewAnalysis={() => setViewMode("landing")}
          onOpenCommandPalette={() => setCmdOpen(true)}
          onOpenSettings={() => setSettingsOpen(true)}
          externalPrompt={externalPrompt}
          onClearExternalPrompt={() => setExternalPrompt(null)}
          onTriggerFilePrompt={handleTriggerFilePrompt}
        />
      ) : (
        <div className="relative min-h-screen overflow-x-hidden">
          <GlobalBackground />
          <FloatingNavbar
            theme={theme}
            onSetTheme={setTheme}
            onOpenCommandPalette={() => setCmdOpen(true)}
            onOpenHelp={() => setHelpOpen(true)}
          />

          <div className="pointer-events-none fixed inset-0 z-40">
            <div className="absolute top-0 left-0 right-0 h-32 bg-gradient-to-b from-[#f5f5f7] via-[#f5f5f7]/80 to-transparent dark:from-[#18181b] dark:via-[#18181b]/80" />
          </div>

          <main className="relative z-0">
            <HeroSection />

            <section className="pb-10 md:pb-16 px-4 md:px-6">
              {sessions.length > 0 && activeSession && (
                <div className="max-w-2xl mx-auto mb-3 md:mb-5 flex justify-center">
                  <button
                    onClick={() => setViewMode("workspace")}
                    className="group max-w-full inline-flex items-center gap-2 md:gap-2.5 px-3.5 md:px-4 py-2 min-h-[44px] md:min-h-0 rounded-full bg-[#fcfcfd]/90 dark:bg-[#212124]/90 hover:bg-[#fcfcfd] dark:hover:bg-[#2a2a2e] border border-zinc-900/[0.09] dark:border-white/[0.09] hover:border-blue-500/40 shadow-sm transition-all text-xs"
                  >
                    <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse shrink-0" />
                    <GitBranch size={13} className="text-blue-500 shrink-0" />
                    <span className="font-semibold text-zinc-800 dark:text-[#ececf1] truncate min-w-0">
                      {activeSession.repo.fullName}
                    </span>
                    <span className="text-zinc-500 dark:text-zinc-400 hidden sm:inline shrink-0">
                      ({activeSession.repo.totalFiles} files)
                    </span>
                    <span className="inline-flex items-center gap-1 pl-2 ml-0.5 md:ml-1 border-l border-zinc-900/10 dark:border-white/10 font-semibold text-blue-600 dark:text-blue-400 group-hover:translate-x-0.5 transition-transform shrink-0 whitespace-nowrap">
                      <Sparkles size={12} />
                      Open Workspace
                      <ArrowRight size={12} />
                    </span>
                  </button>
                </div>
              )}
              <AIConfigContainer onAnalyze={handleAnalyze} />
            </section>

            <WorkflowSection />
            <AboutSection />
          </main>

          <Footer />
        </div>
      )}

      <LoadingModal
        isOpen={isLoading}
        target={loadingTarget}
        isFolder={loadingIsFolder}
        startedAt={loadingStartedAt}
        currentStep={currentProgressStep}
        totalStages={loadingTotalStages}
        completedStages={loadingCompletedStages}
        isCompleting={isCompleting}
        onCancel={handleCancelAnalyze}
        onRetry={handleRetryAnalyze}
        onCloseError={handleCloseErrorModal}
        onOpenSettings={() => setSettingsOpen(true)}
      />

      <CommandPalette
        open={cmdOpen}
        onOpenChange={setCmdOpen}
        sessions={sessions}
        activeRepo={activeSession?.repo || null}
        theme={theme}
        onSetTheme={setTheme}
        onSelectSession={(id) => {
          setActiveSessionId(id);
          setViewMode("workspace");
        }}
        onSelectArtifact={(tab) => {
          setActiveArtifact(tab);
          setViewMode("workspace");
        }}
        onAnalyzeSample={(url) => handleAnalyze("summarize", url)}
        onOpenSettings={() => setSettingsOpen(true)}
        onAskAboutFile={(filePath) => {
          setViewMode("workspace");
          handleTriggerFilePrompt(filePath, "explain");
        }}
      />

      <SettingsModal isOpen={settingsOpen} onClose={() => setSettingsOpen(false)} />
      <HelpShortcutsModal open={helpOpen} onClose={() => setHelpOpen(false)} />
    </>
  );
};

export default Index;
