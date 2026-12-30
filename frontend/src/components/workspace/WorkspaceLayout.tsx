import { useState, useEffect } from "react";
import {
  PanelLeftOpen,
  PanelRightOpen,
  GitBranch,
  Star,
  Settings,
  Command as CommandIcon,
  ArrowLeft,
  Sparkles,
  MessageSquare,
  Layers,
  FileText,
  Network,
  BookOpen,
  Terminal,
  Bug,
  FolderTree,
} from "lucide-react";
import { ResizablePanelGroup, ResizablePanel, ResizableHandle } from "@/components/ui/resizable";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { AnalyzedRepo } from "@/lib/repoAnalyzer";
import { ArtifactTabId, ChatMessage, WorkspaceSession } from "@/hooks/useWorkspaceStore";
import { WorkspaceSidebar } from "./WorkspaceSidebar";
import { WorkspaceChat } from "./WorkspaceChat";
import { ArtifactPane } from "./ArtifactPane";
import { AI_SETTINGS_EVENT, getAISettings } from "@/lib/aiClient";
import { Theme } from "@/hooks/useTheme";
import { ThemeSwitcher } from "@/components/ThemeSwitcher";
import { useIsMobile } from "@/hooks/use-mobile";

interface WorkspaceLayoutProps {
  sessions: WorkspaceSession[];
  activeSession: WorkspaceSession;
  theme: Theme;
  onSetTheme: (theme: Theme) => void;
  onSelectSession: (repoId: string) => void;
  onDeleteSession: (repoId: string) => void;
  onTogglePin: (repoId: string) => void;
  onSetArtifactTab: (tab: ArtifactTabId) => void;
  onAddMessage: (repoId: string, msg: ChatMessage) => void;
  onUpdateMessage: (repoId: string, msgId: string, updater: (msg: ChatMessage) => ChatMessage) => void;
  onUpdateRepo?: (sessionId: string, updater: (repo: AnalyzedRepo) => AnalyzedRepo) => void;
  onToggleTechDebt: (repoId: string, debtId: string) => void;
  onNewAnalysis: () => void;
  onOpenCommandPalette: () => void;
  onOpenSettings: () => void;
  externalPrompt: { file?: string; message: string; autoSend: boolean } | null;
  onClearExternalPrompt: () => void;
  onTriggerFilePrompt: (filePath: string, action?: "explain" | "fix" | "chat") => void;
}

export const WorkspaceLayout = ({
  sessions,
  activeSession,
  theme,
  onSetTheme,
  onSelectSession,
  onDeleteSession,
  onTogglePin,
  onSetArtifactTab,
  onAddMessage,
  onUpdateMessage,
  onUpdateRepo,
  onToggleTechDebt,
  onNewAnalysis,
  onOpenCommandPalette,
  onOpenSettings,
  externalPrompt,
  onClearExternalPrompt,
  onTriggerFilePrompt,
}: WorkspaceLayoutProps) => {
  const isMobile = useIsMobile();
  const [vvHeight, setVvHeight] = useState<number | null>(null);
  const [sidebarOpen, setSidebarOpen] = useState(() =>
    typeof window === "undefined" ? true : window.innerWidth >= 1024
  );
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [artifactOpen, setArtifactOpen] = useState(true);
  const [mobileView, setMobileView] = useState<"chat" | "artifacts">("chat");
  const [fileTarget, setFileTarget] = useState<{
    path: string;
    line?: number;
    endLine?: number;
    seq: number;
  } | null>(null);

  const handleOpenCitation = (path: string, startLine: number, endLine?: number) => {
    onSetArtifactTab("files");
    setArtifactOpen(true);
    setMobileView("artifacts");
    setFileTarget({ path, line: startLine, endLine, seq: Date.now() });
  };

  useEffect(() => {
    if (!isMobile || typeof window === "undefined" || !window.visualViewport) {
      setVvHeight(null);
      return;
    }
    const vv = window.visualViewport;
    const update = () => setVvHeight(Math.round(vv.height));
    update();
    vv.addEventListener("resize", update);
    vv.addEventListener("scroll", update);
    return () => {
      vv.removeEventListener("resize", update);
      vv.removeEventListener("scroll", update);
    };
  }, [isMobile]);

  const repo: AnalyzedRepo = activeSession.repo;
  const [aiSettings, setAiSettings] = useState(() => getAISettings());

  useEffect(() => {
    const syncSettings = () => setAiSettings(getAISettings());
    window.addEventListener(AI_SETTINGS_EVENT, syncSettings);
    return () => window.removeEventListener(AI_SETTINGS_EVENT, syncSettings);
  }, []);

  return (
    <div
      style={isMobile && vvHeight ? { height: `${vvHeight}px` } : undefined}
      className="h-[100dvh] w-full flex flex-col overflow-hidden overscroll-none bg-[#f5f5f7] dark:bg-[#18181b] text-zinc-900 dark:text-[#ececf1]"
    >
      {/* Top SaaS Header */}
      <header className="min-h-[56px] pt-[env(safe-area-inset-top)] pl-[max(0.75rem,env(safe-area-inset-left))] pr-[max(0.75rem,env(safe-area-inset-right))] md:px-4 border-b border-zinc-900/[0.08] dark:border-white/[0.08] bg-[#fcfcfd]/95 dark:bg-[#212124]/95 backdrop-blur-xl flex items-center justify-between gap-2 shrink-0 z-20">
        <div className="flex items-center gap-1 min-w-0">
          {/* Mobile Sidebar Toggle */}
          <button
            type="button"
            onClick={() => setMobileSidebarOpen(true)}
            title="Open Workspaces"
            aria-label="Open Workspaces"
            className="md:hidden w-11 h-11 flex items-center justify-center rounded-lg text-zinc-600 dark:text-zinc-300 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-white/[0.06] transition-colors shrink-0"
          >
            <PanelLeftOpen size={18} />
          </button>

          <button
            type="button"
            onClick={onNewAnalysis}
            className="flex items-center gap-1 text-sm font-bold tracking-tight px-1.5 py-2 min-h-[44px] md:min-h-0 md:px-2 md:py-1 rounded-lg hover:bg-zinc-100 dark:hover:bg-white/[0.06] transition-colors shrink-0"
          >
            <ArrowLeft size={14} className="text-zinc-400" />
            <span>Repo</span>
            <span className="text-blue-600 dark:text-blue-400">AI</span>
          </button>

          <span className="text-zinc-300 dark:text-zinc-700 hidden sm:inline">/</span>

          <div className="hidden sm:flex items-center gap-2 px-2.5 py-1 rounded-lg bg-[#ededf0]/80 dark:bg-[#18181b] border border-zinc-900/[0.07] dark:border-white/[0.08] min-w-0">
            <GitBranch size={13} className="text-blue-500 shrink-0" />
            <span className="text-xs font-semibold truncate max-w-[160px] lg:max-w-[220px]">
              {repo.fullName}
            </span>
            {repo.stars !== undefined && (
              <span className="hidden lg:inline-flex items-center gap-1 text-[11px] text-zinc-500 dark:text-zinc-400">
                <Star size={11} className="text-amber-500 fill-amber-500" />
                {repo.stars.toLocaleString()}
              </span>
            )}
            <span className="text-[10px] px-1.5 py-0.5 rounded bg-blue-500/10 text-blue-600 dark:text-blue-400 font-medium">
              {repo.language}
            </span>
          </div>
        </div>

        {/* Mobile Chat / Artifacts Switcher */}
        <div className="flex md:hidden items-center p-0.5 rounded-lg bg-[#ededf0] dark:bg-[#141416] border border-zinc-900/[0.07] dark:border-white/[0.07] shrink-0">
          <button
            type="button"
            onClick={() => setMobileView("chat")}
            className={`flex items-center gap-1 px-2.5 min-h-[38px] rounded-md text-[13px] font-medium whitespace-nowrap transition-colors ${
              mobileView === "chat"
                ? "bg-[#fcfcfd] dark:bg-[#2a2a2e] text-zinc-900 dark:text-white shadow-sm"
                : "text-zinc-600 dark:text-zinc-400"
            }`}
          >
            <MessageSquare size={13} />
            Chat
          </button>
          <button
            type="button"
            onClick={() => setMobileView("artifacts")}
            className={`flex items-center gap-1 px-2.5 min-h-[38px] rounded-md text-[13px] font-medium whitespace-nowrap transition-colors ${
              mobileView === "artifacts"
                ? "bg-[#fcfcfd] dark:bg-[#2a2a2e] text-zinc-900 dark:text-white shadow-sm"
                : "text-zinc-600 dark:text-zinc-400"
            }`}
          >
            <Layers size={13} />
            Artifacts
          </button>
        </div>

        {/* Right Controls */}
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={onOpenCommandPalette}
            className="hidden lg:flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs text-zinc-500 dark:text-zinc-400 bg-[#ededf0]/80 dark:bg-[#18181b] border border-zinc-900/[0.07] dark:border-white/[0.08] hover:border-blue-500/40 transition-colors"
          >
            <CommandIcon size={12} />
            <span>Command</span>
            <kbd className="text-[10px] px-1.5 py-0.5 rounded bg-[#fcfcfd] dark:bg-[#212124] font-mono border border-zinc-900/[0.08] dark:border-white/[0.08]">
              ⌘K
            </kbd>
          </button>

          <button
            type="button"
            onClick={onOpenSettings}
            className="hidden sm:flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-[#ededf0]/80 dark:bg-[#18181b] border border-zinc-900/[0.07] dark:border-white/[0.08] hover:border-blue-500/40 transition-colors"
          >
            <Sparkles size={13} className="text-blue-500" />
            <span className="hidden md:inline">
              {aiSettings.provider === "repoai"
                ? "RepoAI AI"
                : aiSettings.provider === "openai"
                ? "OpenAI"
                : aiSettings.provider === "groq"
                ? "Groq"
                : "Google Gemini"}
            </span>
            <Settings size={13} className="text-zinc-400" />
          </button>

          <div className="hidden sm:block">
            <ThemeSwitcher theme={theme} onChange={onSetTheme} layoutId="workspace-theme-pill" />
          </div>
        </div>
      </header>

      {/* Main Split Body */}
      <div className="flex-1 min-h-0 flex overflow-hidden relative">
        <WorkspaceSidebar
          sessions={sessions}
          activeSessionId={activeSession.id}
          sidebarOpen={sidebarOpen}
          mobileSidebarOpen={mobileSidebarOpen}
          onSetSidebarOpen={setSidebarOpen}
          onSetMobileSidebarOpen={setMobileSidebarOpen}
          onSelectSession={onSelectSession}
          onDeleteSession={onDeleteSession}
          onTogglePin={onTogglePin}
          onNewAnalysis={onNewAnalysis}
        />

        {/* Single Responsive Chat / Artifacts Mount (kept mounted on mobile to preserve state) */}
        {isMobile ? (
          <div className="flex-1 min-h-0 overflow-hidden relative">
            <div className={mobileView === "chat" ? "h-full" : "hidden"}>
              <WorkspaceChat
                sessionId={activeSession.id}
                repo={repo}
                messages={activeSession.messages}
                onAddMessage={(msg) => onAddMessage(activeSession.id, msg)}
                onUpdateMessage={(msgId, updater) => onUpdateMessage(activeSession.id, msgId, updater)}
                onUpdateRepo={(updated) => onUpdateRepo?.(activeSession.id, () => updated)}
                onOpenCitation={handleOpenCitation}
                onOpenSettings={onOpenSettings}
                externalPrompt={externalPrompt}
                onClearExternalPrompt={onClearExternalPrompt}
              />
            </div>
            <div className={mobileView === "artifacts" ? "h-full" : "hidden"}>
              <ArtifactPane
                repo={repo}
                activeTab={activeSession.activeArtifact}
                onTabChange={onSetArtifactTab}
                onUpdateRepo={(updated) => onUpdateRepo?.(activeSession.id, () => updated)}
                onOpenSettings={onOpenSettings}
                fileTarget={fileTarget}
                onNodeAction={(nodeId, action) => {
                  setMobileView("chat");
                  onTriggerFilePrompt(nodeId, action);
                }}
                onToggleTechDebt={(debtId) => onToggleTechDebt(activeSession.id, debtId)}
                onAskAboutFile={(filePath) => {
                  setMobileView("chat");
                  onTriggerFilePrompt(filePath, "explain");
                }}
              />
            </div>
          </div>
        ) : (
          <div className="flex flex-1 overflow-hidden">
            <ResizablePanelGroup direction="horizontal">
              <ResizablePanel defaultSize={artifactOpen ? 46 : 100} minSize={30}>
                <WorkspaceChat
                  sessionId={activeSession.id}
                  repo={repo}
                  messages={activeSession.messages}
                  onAddMessage={(msg) => onAddMessage(activeSession.id, msg)}
                  onUpdateMessage={(msgId, updater) => onUpdateMessage(activeSession.id, msgId, updater)}
                  onUpdateRepo={(updated) => onUpdateRepo?.(activeSession.id, () => updated)}
                  onOpenCitation={handleOpenCitation}
                  onOpenSettings={onOpenSettings}
                  externalPrompt={externalPrompt}
                  onClearExternalPrompt={onClearExternalPrompt}
                />
              </ResizablePanel>

              {artifactOpen && (
                <>
                  <ResizableHandle withHandle className="bg-zinc-900/[0.08] dark:bg-white/[0.08]" />
                  <ResizablePanel defaultSize={54} minSize={30}>
                    <ArtifactPane
                      repo={repo}
                      activeTab={activeSession.activeArtifact}
                      onTabChange={onSetArtifactTab}
                      onClose={() => setArtifactOpen(false)}
                      onUpdateRepo={(updated) => onUpdateRepo?.(activeSession.id, () => updated)}
                      onOpenSettings={onOpenSettings}
                      fileTarget={fileTarget}
                      onNodeAction={(nodeId, action) => onTriggerFilePrompt(nodeId, action)}
                      onToggleTechDebt={(debtId) => onToggleTechDebt(activeSession.id, debtId)}
                      onAskAboutFile={(filePath) => onTriggerFilePrompt(filePath, "explain")}
                    />
                  </ResizablePanel>
                </>
              )}
            </ResizablePanelGroup>

            {/* Collapsed Artifacts Rail (desktop) */}
            {!artifactOpen && (
              <nav
                aria-label="Collapsed Artifacts Pane"
                className="hidden sm:flex w-[52px] shrink-0 border-l border-zinc-900/[0.08] dark:border-white/[0.08] bg-[#fcfcfd] dark:bg-[#212124] flex-col items-center py-2.5 gap-1.5 animate-in fade-in-0 slide-in-from-right-1 duration-150 motion-reduce:animate-none"
              >
                <Tooltip delayDuration={200}>
                  <TooltipTrigger asChild>
                    <button
                      type="button"
                      onClick={() => setArtifactOpen(true)}
                      aria-label="Open Artifacts Pane"
                      className="w-9 h-9 flex items-center justify-center rounded-lg text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-200/70 dark:hover:bg-white/[0.08] transition-colors duration-150 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/60"
                    >
                      <PanelRightOpen size={16} />
                    </button>
                  </TooltipTrigger>
                  <TooltipContent side="left" className="text-xs font-medium">
                    Open Artifacts Pane
                  </TooltipContent>
                </Tooltip>

                <div className="w-6 h-px bg-zinc-900/[0.08] dark:bg-white/[0.08] my-0.5" />

                <div className="flex flex-col items-center gap-1 w-full px-1.5">
                  {(
                    [
                      { id: "summarize", label: "Summary", icon: FileText },
                      { id: "visualize", label: "Code Map", icon: Network },
                      { id: "readme", label: "README", icon: BookOpen },
                      { id: "setup", label: "Setup", icon: Terminal },
                      { id: "techdebt", label: "Tech Debt", icon: Bug },
                      { id: "files", label: "Files", icon: FolderTree },
                    ] as const
                  ).map((tab) => {
                    const Icon = tab.icon;
                    const isActive = activeSession.activeArtifact === tab.id;
                    return (
                      <Tooltip key={tab.id} delayDuration={200}>
                        <TooltipTrigger asChild>
                          <button
                            type="button"
                            onClick={() => {
                              onSetArtifactTab(tab.id);
                              setArtifactOpen(true);
                            }}
                            aria-label={tab.label}
                            aria-pressed={isActive}
                            className={`relative w-9 h-9 flex items-center justify-center rounded-lg transition-colors duration-150 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/60 ${
                              isActive
                                ? "bg-zinc-900/[0.06] dark:bg-white/[0.09] text-blue-600 dark:text-blue-400"
                                : "text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-200/70 dark:hover:bg-white/[0.08]"
                            }`}
                          >
                            {isActive && (
                              <span
                                aria-hidden="true"
                                className="absolute right-0.5 top-2 bottom-2 w-[2.5px] rounded-full bg-blue-600 dark:bg-blue-400"
                              />
                            )}
                            <Icon size={16} />
                          </button>
                        </TooltipTrigger>
                        <TooltipContent side="left" className="text-xs font-medium">
                          {tab.label}
                        </TooltipContent>
                      </Tooltip>
                    );
                  })}
                </div>
              </nav>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
