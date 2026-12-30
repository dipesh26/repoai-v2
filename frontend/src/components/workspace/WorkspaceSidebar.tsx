import { useState, useEffect } from "react";
import {
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Pin,
  Trash2,
  Search,
  MessageSquare,
  X,
  ChevronDown,
  ChevronRight,
  MoreHorizontal,
} from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { WorkspaceSession } from "@/hooks/useWorkspaceStore";
import { sortSessions } from "@/lib/sessionOrder";

interface WorkspaceSidebarProps {
  sessions: WorkspaceSession[];
  activeSessionId: string;
  sidebarOpen: boolean;
  mobileSidebarOpen: boolean;
  onSetSidebarOpen: (open: boolean) => void;
  onSetMobileSidebarOpen: (open: boolean) => void;
  onSelectSession: (repoId: string) => void;
  onDeleteSession: (repoId: string) => void;
  onTogglePin: (repoId: string) => void;
  onNewAnalysis: () => void;
}

export const WorkspaceSidebar = ({
  sessions,
  activeSessionId,
  sidebarOpen,
  mobileSidebarOpen,
  onSetSidebarOpen,
  onSetMobileSidebarOpen,
  onSelectSession,
  onDeleteSession,
  onTogglePin,
  onNewAnalysis,
}: WorkspaceSidebarProps) => {
  const [sidebarSearch, setSidebarSearch] = useState("");
  const [pinnedOpen, setPinnedOpen] = useState(true);
  const [recentsOpen, setRecentsOpen] = useState(true);
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);

  useEffect(() => {
    if (!openMenuId) return;
    const handleScroll = (event: Event) => {
      if (
        event.target instanceof Element &&
        event.target.closest("[data-radix-menu-content]")
      ) {
        return;
      }
      setOpenMenuId(null);
    };
    const handleResize = () => setOpenMenuId(null);

    window.addEventListener("scroll", handleScroll, true);
    window.addEventListener("resize", handleResize);
    return () => {
      window.removeEventListener("scroll", handleScroll, true);
      window.removeEventListener("resize", handleResize);
    };
  }, [openMenuId]);

  const orderedSessions = sortSessions(sessions);
  const filteredSessions = orderedSessions.filter((s) =>
    s.repo.fullName.toLowerCase().includes(sidebarSearch.toLowerCase())
  );
  const pinnedSessions = filteredSessions.filter((s) => s.pinned);
  const recentSessions = filteredSessions.filter((s) => !s.pinned);

  const renderSessionRow = (s: WorkspaceSession, isPinned: boolean) => {
    const isActive = s.id === activeSessionId;
    const isMenuOpen = openMenuId === s.id;

    return (
      <div
        key={s.id}
        className={`group relative flex items-center gap-1 rounded-xl px-1.5 py-1 transition-colors min-w-0 ${
          isActive
            ? "bg-[#fcfcfd] dark:bg-[#232328] text-zinc-900 dark:text-[#ececf1] shadow-sm ring-1 ring-zinc-900/[0.08] dark:ring-white/[0.09]"
            : "text-zinc-700 dark:text-zinc-300 hover:bg-zinc-200/70 dark:hover:bg-white/[0.06]"
        }`}
      >
        <button
          type="button"
          onClick={() => {
            onSelectSession(s.id);
            setOpenMenuId(null);
            onSetMobileSidebarOpen(false);
          }}
          aria-current={isActive ? "page" : undefined}
          className="flex-1 min-w-0 flex items-center gap-2.5 px-2 py-1.5 min-h-[40px] md:min-h-0 rounded-lg text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/60"
        >
          {isPinned ? (
            <Pin
              size={13}
              className={`shrink-0 ${
                isActive
                  ? "text-blue-600 dark:text-blue-400"
                  : "text-zinc-400 dark:text-zinc-500"
              }`}
            />
          ) : (
            <MessageSquare
              size={13}
              className={`shrink-0 ${
                isActive
                  ? "text-blue-600 dark:text-blue-400"
                  : "text-zinc-400 dark:text-zinc-500"
              }`}
            />
          )}
          <span className="text-sm md:text-[13px] font-medium truncate">
            {s.repo.fullName}
          </span>
        </button>

        <DropdownMenu
          modal={false}
          open={isMenuOpen}
          onOpenChange={(open) =>
            setOpenMenuId((prev) => (open ? s.id : prev === s.id ? null : prev))
          }
        >
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              onClick={(e) => e.stopPropagation()}
              aria-label="Chat options"
              className={`w-9 h-9 md:w-7 md:h-7 flex items-center justify-center rounded-lg text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-200/80 dark:hover:bg-white/[0.1] transition-opacity shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/60 ${
                isActive || isMenuOpen
                  ? "opacity-100"
                  : "opacity-100 md:opacity-0 md:group-hover:opacity-100 md:group-focus-within:opacity-100"
              }`}
            >
              <MoreHorizontal size={15} />
            </button>
          </DropdownMenuTrigger>

          <DropdownMenuContent
            align="end"
            side="bottom"
            sideOffset={4}
            collisionPadding={8}
            onClick={(e) => e.stopPropagation()}
            className="w-36 max-h-[var(--radix-dropdown-menu-content-available-height)] overflow-y-auto rounded-xl bg-[#fcfcfd] dark:bg-[#212124] border border-zinc-900/[0.09] dark:border-white/[0.09] shadow-xl p-1 z-[60]"
          >
            <DropdownMenuItem
              onSelect={() => {
                onTogglePin(s.id);
                setOpenMenuId(null);
              }}
              className="flex items-center gap-2 px-2.5 py-2 md:py-1.5 min-h-[44px] md:min-h-0 rounded-lg text-sm md:text-xs text-zinc-700 dark:text-zinc-200 focus:bg-zinc-100 dark:focus:bg-white/[0.07] focus:text-zinc-700 dark:focus:text-zinc-200 cursor-pointer"
            >
              <Pin size={13} />
              <span>{s.pinned ? "Unpin" : "Pin"}</span>
            </DropdownMenuItem>
            <DropdownMenuItem
              onSelect={() => {
                onDeleteSession(s.id);
                setOpenMenuId(null);
              }}
              className="flex items-center gap-2 px-2.5 py-2 md:py-1.5 min-h-[44px] md:min-h-0 rounded-lg text-sm md:text-xs text-red-600 dark:text-red-400 focus:bg-red-50 dark:focus:bg-red-500/10 focus:text-red-600 dark:focus:text-red-400 cursor-pointer"
            >
              <Trash2 size={13} />
              <span>Delete</span>
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    );
  };

  const sidebarContent = (
    <div className="h-full w-full flex flex-col overflow-x-hidden bg-[#ededf0]/95 dark:bg-[#141416] pb-[env(safe-area-inset-bottom)] md:pb-0">
      {/* Dedicated Mobile Drawer Header Row */}
      <div className="md:hidden flex items-center justify-between px-3 pt-[max(0.75rem,env(safe-area-inset-top))] pb-2 border-b border-zinc-900/[0.07] dark:border-white/[0.07]">
        <span className="text-sm font-semibold text-zinc-900 dark:text-[#ececf1] px-1">
          Workspaces
        </span>
        <button
          type="button"
          onClick={() => onSetMobileSidebarOpen(false)}
          aria-label="Close Workspaces"
          className="w-11 h-11 flex items-center justify-center rounded-xl text-zinc-600 dark:text-zinc-300 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-200/60 dark:hover:bg-white/[0.08] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/60"
        >
          <X size={18} />
        </button>
      </div>

      {/* Top Actions & Filter */}
      <div className="p-3 space-y-2.5 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={() => {
              onSetMobileSidebarOpen(false);
              onNewAnalysis();
            }}
            className="flex-1 min-w-0 flex items-center justify-center gap-2 px-3 py-2.5 min-h-[44px] md:min-h-0 rounded-xl bg-blue-600 hover:bg-blue-500 active:scale-[0.99] text-white text-sm md:text-xs font-semibold shadow-sm shadow-blue-600/20 transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-[#141416]"
          >
            <Plus size={15} className="shrink-0" />
            <span className="truncate">New Repository</span>
          </button>

          <button
            type="button"
            onClick={() => onSetSidebarOpen(false)}
            title="Collapse Sidebar"
            aria-label="Collapse Sidebar"
            className="hidden md:flex p-2.5 rounded-xl bg-[#fcfcfd] dark:bg-[#1c1c1f] border border-zinc-900/[0.07] dark:border-white/[0.07] text-zinc-500 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-white/[0.06] transition-colors shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/60"
          >
            <PanelLeftClose size={16} />
          </button>
        </div>

        {sessions.length > 2 && (
          <div className="flex items-center gap-2 px-2.5 py-1.5 rounded-xl bg-[#fcfcfd] dark:bg-[#1c1c1f] border border-zinc-900/[0.07] dark:border-white/[0.07] focus-within:border-blue-500/40 focus-within:ring-2 focus-within:ring-blue-500/10 transition-all min-w-0">
            <Search size={13} className="text-zinc-400 shrink-0" />
            <input
              type="text"
              value={sidebarSearch}
              onChange={(e) => setSidebarSearch(e.target.value)}
              placeholder="Filter workspaces..."
              aria-label="Filter workspaces"
              className="w-full min-w-0 bg-transparent text-xs text-zinc-800 dark:text-zinc-200 placeholder:text-zinc-400 focus:outline-none"
            />
            {sidebarSearch && (
              <button
                type="button"
                onClick={() => setSidebarSearch("")}
                aria-label="Clear filter"
                className="p-0.5 rounded text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 transition-colors shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/60"
              >
                <X size={12} />
              </button>
            )}
          </div>
        )}
      </div>

      {/* Scrollable Session Lists */}
      <div
        className="flex-1 overflow-y-auto overflow-x-hidden px-2.5 pb-4 space-y-4"
        onClick={() => openMenuId && setOpenMenuId(null)}
      >
        {/* Pinned Section */}
        {pinnedSessions.length > 0 && (
          <div className="space-y-1">
            <button
              type="button"
              onClick={() => setPinnedOpen(!pinnedOpen)}
              aria-expanded={pinnedOpen}
              className="w-full flex items-center justify-between px-2 py-1 rounded-lg text-[11px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400 hover:text-zinc-800 dark:hover:text-zinc-200 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/60"
            >
              <span className="flex items-center gap-1">
                {pinnedOpen ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
                <span>Pinned</span>
              </span>
              <span className="text-[10px] font-medium tabular-nums text-zinc-400 dark:text-zinc-500">
                {pinnedSessions.length}
              </span>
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
            aria-expanded={recentsOpen}
            className="w-full flex items-center justify-between px-2 py-1 rounded-lg text-[11px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400 hover:text-zinc-800 dark:hover:text-zinc-200 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/60"
          >
            <span className="flex items-center gap-1">
              {recentsOpen ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
              <span>Recents</span>
            </span>
            <span className="text-[10px] font-medium tabular-nums text-zinc-400 dark:text-zinc-500">
              {recentSessions.length}
            </span>
          </button>
          {recentsOpen && (
            <div className="space-y-0.5">
              {recentSessions.length > 0 ? (
                recentSessions.map((s) => renderSessionRow(s, false))
              ) : (
                <div className="px-3 py-2 text-xs text-zinc-400 dark:text-zinc-500">
                  {sidebarSearch ? "No matching workspaces" : "No recent chats"}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );

  return (
    <>
      {/* Collapsed Left Sidebar Rail (desktop) */}
      {!sidebarOpen && (
        <div className="hidden md:flex w-12 shrink-0 border-r border-zinc-900/[0.08] dark:border-white/[0.08] bg-[#ededf0]/70 dark:bg-[#141416] flex-col items-center gap-2 pt-3">
          <button
            type="button"
            onClick={() => onSetSidebarOpen(true)}
            title="Open Sidebar"
            aria-label="Open Sidebar"
            className="p-2 rounded-xl text-zinc-500 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-200/70 dark:hover:bg-white/[0.08] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/60"
          >
            <PanelLeftOpen size={16} />
          </button>
          <button
            type="button"
            onClick={onNewAnalysis}
            title="New Repository"
            aria-label="New Repository"
            className="p-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white shadow-sm shadow-blue-600/20 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
          >
            <Plus size={15} />
          </button>
        </div>
      )}

      {/* Desktop Left Collapsible Sidebar */}
      {sidebarOpen && (
        <aside className="w-64 shrink-0 border-r border-zinc-900/[0.08] dark:border-white/[0.08] hidden md:block overflow-hidden">
          {sidebarContent}
        </aside>
      )}

      {/* Mobile Sidebar Drawer */}
      {mobileSidebarOpen && (
        <div
          className="md:hidden fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex"
          onClick={() => onSetMobileSidebarOpen(false)}
        >
          <div
            className="w-72 max-w-[85vw] h-full pl-[env(safe-area-inset-left)] border-r border-zinc-900/[0.08] dark:border-white/[0.08] shadow-2xl relative overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            {sidebarContent}
          </div>
        </div>
      )}
    </>
  );
};
