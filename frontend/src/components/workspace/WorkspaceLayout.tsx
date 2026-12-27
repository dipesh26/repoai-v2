import { useState, useEffect } from "react";
import {
  PanelLeftClose,
  PanelLeftOpen,
  PanelRightClose,
  PanelRightOpen,
  Plus,
  GitBranch,
  Star,
  Settings,
  Command as CommandIcon,
  Pin,
  Trash2,
  ArrowLeft,
  Sparkles,
  Search,
  MessageSquare,
  Layers,
  X,
  ChevronDown,
  ChevronRight,
  MoreHorizontal,
} from "lucide-react";
import { ResizablePanelGroup, ResizablePanel, ResizableHandle } from "@/components/ui/resizable";
import { AnalyzedRepo } from "@/lib/repoAnalyzer";
import { ArtifactTabId, ChatMessage, WorkspaceSession } from "@/hooks/useWorkspaceStore";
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
  const [sidebarSearch, setSidebarSearch] = useState("");
  const [pinnedOpen, setPinnedOpen] = useState(true);
  const [recentsOpen, setRecentsOpen] = useState(true);
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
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

  const filteredSessions = sessions.filter((s) =>
    s.repo.fullName.toLowerCase().includes(sidebarSearch.toLowerCase())
  );
  const pinnedSessions = filteredSessions.filter((s) => s.pinned);
  const recentSessions = filteredSessions.filter((s) => !s.pinned);

  const renderSessionRow = (s: WorkspaceSession, showLeadingIcon: boolean) => {
    const isActive = s.id === activeSession.id;
    const isMenuOpen = openMenuId === s.id;

    return (
      <div
        key={s.id}
        onClick={() => {
          onSelectSession(s.id);
          setOpenMenuId(null);
          setMobileSidebarOpen(false);
        }}
        className={`group relative flex items-center justify-between gap-2 px-3 py-2 min-h-[44px] md:min-h-0 rounded-xl cursor-pointer transition-colors ${
          isActive
            ? "bg-[#e4e4e8] dark:bg-[#2a2a2e] text-zinc-900 dark:text-[#ececf1]"
            : "text-zinc-700 dark:text-zinc-300 hover:bg-zinc-200/60 dark:hover:bg-white/[0.06]"
        }`}
      >
        <div className="flex items-center gap-2.5 min-w-0 flex-1">
          {showLeadingIcon && (
            <MessageSquare size={14} className="text-zinc-500 dark:text-zinc-400 shrink-0" />
          )}
          <span className="text-sm md:text-[13px] font-medium truncate">{s.repo.fullName}</span>
        </div>

        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setOpenMenuId(isMenuOpen ? null : s.id);
          }}
          aria-label="Chat options"
          className={`w-11 h-11 md:w-auto md:h-auto md:p-1 flex items-center justify-center rounded-lg text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-300/60 dark:hover:bg-white/[0.1] transition-opacity shrink-0 ${
            isActive || isMenuOpen ? "opacity-100" : "opacity-100 md:opacity-0 md:group-hover:opacity-100"
          }`}
        >
          <MoreHorizontal size={16} />
        </button>

        {isMenuOpen && (
          <div
            onClick={(e) => e.stopPropagation()}
            className="absolute right-2 top-full mt-1 w-36 rounded-xl bg-[#fcfcfd] dark:bg-[#212124] border border-zinc-900/[0.09] dark:border-white/[0.09] shadow-xl p-1 z-40"
          >
            <button
              type="button"
              onClick={() => {
                onTogglePin(s.id);
                setOpenMenuId(null);
              }}
              className="w-full flex items-center gap-2 px-2.5 py-2 md:py-1.5 min-h-[44px] md:min-h-0 rounded-lg text-sm md:text-xs text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/[0.07] transition-colors"
            >
              <Pin size={13} />
              <span>{s.pinned ? "Unpin" : "Pin"}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                onDeleteSession(s.id);
                setOpenMenuId(null);
              }}
              className="w-full flex items-center gap-2 px-2.5 py-2 md:py-1.5 min-h-[44px] md:min-h-0 rounded-lg text-sm md:text-xs text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-500/10 transition-colors"
            >
              <Trash2 size={13} />
              <span>Delete</span>
            </button>
          </div>
        )}
      </div>
    );
  };

  const SidebarContent = (
    <div className="h-full flex flex-col bg-[#ededf0]/95 dark:bg-[#141416] pb-[env(safe-area-inset-bottom)] md:pb-0">
      {/* Dedicated Mobile Drawer Header Row */}
      <div className="md:hidden flex items-center justify-between px-3 pt-[max(0.75rem,env(safe-area-inset-top))] pb-2 border-b border-zinc-900/[0.07] dark:border-white/[0.07]">
        <span className="text-sm font-semibold text-zinc-900 dark:text-[#ececf1] px-1">
          Workspaces
        </span>
        <button
          type="button"
          onClick={() => setMobileSidebarOpen(false)}
          aria-label="Close Workspaces"
          className="w-11 h-11 flex items-center justify-center rounded-xl text-zinc-600 dark:text-zinc-300 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-200/60 dark:hover:bg-white/[0.08] transition-colors"
        >
          <X size={18} />
        </button>
      </div>

      <div className="p-3 space-y-2.5">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setMobileSidebarOpen(false);
              onNewAnalysis();
            }}
            className="flex-1 flex items-center justify-center gap-2 px-3 py-2.5 min-h-[44px] md:min-h-0 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-sm md:text-xs font-semibold shadow-sm shadow-blue-600/20 transition-colors"
          >
            <Plus size={15} />
            New Repository
          </button>

          <button
            type="button"
            onClick={() => setSidebarOpen(false)}
            title="Collapse Sidebar"
            aria-label="Collapse Sidebar"
            className="hidden md:flex p-2.5 rounded-xl bg-[#fcfcfd] dark:bg-[#1c1c1f] border border-zinc-900/[0.07] dark:border-white/[0.07] text-zinc-500 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-white/[0.06] transition-colors shrink-0"
          >
            <PanelLeftClose size={16} />
          </button>
        </div>

        {sessions.length > 2 && (
          <div className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-[#fcfcfd] dark:bg-[#1c1c1f] border border-zinc-900/[0.07] dark:border-white/[0.07]">
            <Search size={12} className="text-zinc-400 shrink-0" />
            <input
              type="text"
              value={sidebarSearch}
              onChange={(e) => setSidebarSearch(e.target.value)}
              placeholder="Filter workspaces..."
              className="w-full bg-transparent text-xs text-zinc-800 dark:text-zinc-200 placeholder:text-zinc-400 focus:outline-none"
            />
          </div>
        )}
      </div>

      <div
        className="flex-1 overflow-y-auto px-2.5 pb-4 space-y-4"
        onClick={() => openMenuId && setOpenMenuId(null)}
      >
        {/* Pinned Section */}
        {pinnedSessions.length > 0 && (
          <div className="space-y-1">
            <button
              type="button"
              onClick={() => setPinnedOpen(!pinnedOpen)}
              className="w-full flex items-center gap-1 px-2 py-1 text-xs font-medium text-zinc-500 dark:text-zinc-400 hover:text-zinc-800 dark:hover:text-zinc-200 transition-colors"
            >
              <span>Pinned</span>
              {pinnedOpen ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
            </button>
            {pinnedOpen && (
              <div className="space-y-0.5">
                {pinnedSessions.map((s) => renderSessionRow(s, true))}
              </div>
            )}
          </div>
        )}

        {/* Recents Section */}
        <div className="space-y-1">
          <button
            type="button"
            onClick={() => setRecentsOpen(!recentsOpen)}
            className="w-full flex items-center gap-1 px-2 py-1 text-xs font-medium text-zinc-500 dark:text-zinc-400 hover:text-zinc-800 dark:hover:text-zinc-200 transition-colors"
          >
            <span>Recents</span>
            {recentsOpen ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
          </button>
          {recentsOpen && (
            <div className="space-y-0.5">
              {recentSessions.length > 0 ? (
                recentSessions.map((s) => renderSessionRow(s, false))
              ) : (
                <div className="px-3 py-2 text-xs text-zinc-400 dark:text-zinc-500">
                  No recent chats
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );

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
        {/* Collapsed Left Sidebar Rail (desktop) */}
        {!sidebarOpen && (
          <div className="hidden md:flex w-11 shrink-0 border-r border-zinc-900/[0.08] dark:border-white/[0.08] bg-[#ededf0]/70 dark:bg-[#141416] flex-col items-center pt-3">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              title="Open Sidebar"
              aria-label="Open Sidebar"
              className="p-2 rounded-lg text-zinc-500 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-200/60 dark:hover:bg-white/[0.07] transition-colors"
            >
              <PanelLeftOpen size={16} />
            </button>
          </div>
        )}
        {/* Desktop Left Collapsible Sidebar */}
        {sidebarOpen && (
          <aside className="w-64 shrink-0 border-r border-zinc-900/[0.08] dark:border-white/[0.08] hidden md:block">
            {SidebarContent}
          </aside>
        )}

        {/* Mobile Sidebar Drawer */}
        {mobileSidebarOpen && (
          <div
            className="md:hidden fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex"
            onClick={() => setMobileSidebarOpen(false)}
          >
            <div
              className="w-72 max-w-[85vw] h-full pl-[env(safe-area-inset-left)] border-r border-zinc-900/[0.08] dark:border-white/[0.08] shadow-2xl relative"
              onClick={(e) => e.stopPropagation()}
            >
              {SidebarContent}
            </div>
          </div>
        )}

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
              <div className="hidden sm:flex w-11 shrink-0 border-l border-zinc-900/[0.08] dark:border-white/[0.08] bg-[#fcfcfd]/80 dark:bg-[#212124]/80 flex-col items-center pt-3">
                <button
                  type="button"
                  onClick={() => setArtifactOpen(true)}
                  title="Open Artifacts Pane"
                  aria-label="Open Artifacts Pane"
                  className="p-2 rounded-lg text-zinc-500 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-200/60 dark:hover:bg-white/[0.07] transition-colors"
                >
                  <PanelRightOpen size={16} />
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
