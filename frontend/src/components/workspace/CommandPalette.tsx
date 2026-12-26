import { useEffect } from "react";
import { Command } from "cmdk";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import {
  FileText,
  Network,
  BookOpen,
  Terminal,
  Bug,
  FolderTree,
  Sun,
  Moon,
  Monitor,
  GitBranch,
  Settings,
  Search,
} from "lucide-react";
import { AnalyzedRepo, SAMPLE_REPOS } from "@/lib/repoAnalyzer";
import { ArtifactTabId, WorkspaceSession } from "@/hooks/useWorkspaceStore";
import { Theme } from "@/hooks/useTheme";

interface CommandPaletteProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  sessions: WorkspaceSession[];
  activeRepo: AnalyzedRepo | null;
  theme: Theme;
  onSetTheme: (theme: Theme) => void;
  onSelectSession: (repoId: string) => void;
  onSelectArtifact: (tab: ArtifactTabId) => void;
  onAnalyzeSample: (url: string) => void;
  onOpenSettings: () => void;
  onAskAboutFile: (filePath: string) => void;
}

export const CommandPalette = ({
  open,
  onOpenChange,
  sessions,
  activeRepo,
  theme,
  onSetTheme,
  onSelectSession,
  onSelectArtifact,
  onAnalyzeSample,
  onOpenSettings,
  onAskAboutFile,
}: CommandPaletteProps) => {
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() === "k" && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        onOpenChange(!open);
      }
    };
    document.addEventListener("keydown", down);
    return () => document.removeEventListener("keydown", down);
  }, [open, onOpenChange]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="w-[calc(100%-2rem)] max-w-xl rounded-2xl bg-[#fcfcfd] dark:bg-[#212124] border border-zinc-900/[0.09] dark:border-white/[0.09] shadow-2xl p-0 overflow-hidden z-[130] [&>button:last-child]:hidden">
        <DialogTitle className="sr-only">Command Palette</DialogTitle>
        <Command className="w-full">
          <div className="flex items-center gap-2.5 px-4 border-b border-zinc-900/[0.07] dark:border-white/[0.07]">
            <Search size={16} className="text-zinc-400 shrink-0" />
            <Command.Input
              autoFocus
              placeholder="Search commands, artifacts, repositories, or files..."
              className="w-full py-3.5 text-sm bg-transparent text-zinc-900 dark:text-[#ececf1] placeholder:text-zinc-400 focus:outline-none"
            />
            <kbd className="text-[10px] px-1.5 py-0.5 rounded bg-[#ededf0] dark:bg-[#141416] text-zinc-500 font-mono">
              ESC
            </kbd>
          </div>

          <Command.List className="max-h-80 overflow-y-auto p-2 space-y-1">
            <Command.Empty className="py-8 text-center text-xs text-zinc-500">
              No matching results found.
            </Command.Empty>

            {activeRepo && (
              <Command.Group heading="Artifacts" className="px-2 py-1.5 text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
                {[
                  { id: "summarize" as ArtifactTabId, label: "Summary", icon: FileText },
                  { id: "visualize" as ArtifactTabId, label: "Code Map", icon: Network },
                  { id: "readme" as ArtifactTabId, label: "README", icon: BookOpen },
                  { id: "setup" as ArtifactTabId, label: "Setup Guide", icon: Terminal },
                  { id: "techdebt" as ArtifactTabId, label: "Tech Debt", icon: Bug },
                  { id: "files" as ArtifactTabId, label: "File Explorer", icon: FolderTree },
                ].map((item) => (
                  <Command.Item
                    key={item.id}
                    onSelect={() => {
                      onSelectArtifact(item.id);
                      onOpenChange(false);
                    }}
                    className="flex items-center gap-2.5 px-3 py-2 rounded-xl text-sm text-slate-700 dark:text-slate-200 cursor-pointer aria-selected:bg-blue-50 dark:aria-selected:bg-blue-500/15 aria-selected:text-blue-600 dark:aria-selected:text-blue-400"
                  >
                    <item.icon size={15} />
                    <span>Open {item.label}</span>
                  </Command.Item>
                ))}
              </Command.Group>
            )}

            {activeRepo && activeRepo.files.length > 0 && (
              <Command.Group heading="Repository Files" className="px-2 py-1.5 text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
                {activeRepo.files.slice(0, 12).map((file) => (
                  <Command.Item
                    key={file.path}
                    value={file.path}
                    onSelect={() => {
                      onAskAboutFile(file.path);
                      onOpenChange(false);
                    }}
                    className="flex items-center justify-between px-3 py-2 rounded-xl text-xs font-mono text-slate-700 dark:text-slate-300 cursor-pointer aria-selected:bg-blue-50 dark:aria-selected:bg-blue-500/15"
                  >
                    <span className="truncate">{file.path}</span>
                    <span className="text-[10px] text-slate-400 ml-2 shrink-0">Ask AI</span>
                  </Command.Item>
                ))}
              </Command.Group>
            )}

            {sessions.length > 0 && (
              <Command.Group heading="Recent Workspaces" className="px-2 py-1.5 text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
                {sessions.map((s) => (
                  <Command.Item
                    key={s.id}
                    value={`${s.repo.fullName}-${s.id}`}
                    onSelect={() => {
                      onSelectSession(s.id);
                      onOpenChange(false);
                    }}
                    className="flex items-center gap-2.5 px-3 py-2 rounded-xl text-sm text-slate-700 dark:text-slate-200 cursor-pointer aria-selected:bg-blue-50 dark:aria-selected:bg-blue-500/15"
                  >
                    <GitBranch size={14} className="text-blue-500" />
                    <span>{s.repo.fullName}</span>
                  </Command.Item>
                ))}
              </Command.Group>
            )}

            <Command.Group heading="Quick Load Sample" className="px-2 py-1.5 text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
              {SAMPLE_REPOS.map((sample) => (
                <Command.Item
                  key={sample.label}
                  value={sample.label}
                  onSelect={() => {
                    onAnalyzeSample(sample.url);
                    onOpenChange(false);
                  }}
                  className="flex items-center justify-between px-3 py-2 rounded-xl text-sm text-slate-700 dark:text-slate-200 cursor-pointer aria-selected:bg-blue-50 dark:aria-selected:bg-blue-500/15"
                >
                  <span>Analyze {sample.label}</span>
                  <span className="text-[10px] px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-500">
                    {sample.tag}
                  </span>
                </Command.Item>
              ))}
            </Command.Group>

            <Command.Group heading="Theme & Preferences" className="px-2 py-1.5 text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
              {[
                { id: "system" as Theme, label: "Theme: System (Default)", icon: Monitor },
                { id: "light" as Theme, label: "Theme: Light", icon: Sun },
                { id: "dark" as Theme, label: "Theme: Dark", icon: Moon },
              ].map((opt) => (
                <Command.Item
                  key={opt.id}
                  onSelect={() => {
                    onSetTheme(opt.id);
                    onOpenChange(false);
                  }}
                  className="flex items-center justify-between px-3 py-2 rounded-xl text-sm text-zinc-700 dark:text-zinc-200 cursor-pointer aria-selected:bg-blue-50 dark:aria-selected:bg-blue-500/15 aria-selected:text-blue-600 dark:aria-selected:text-blue-400"
                >
                  <div className="flex items-center gap-2.5">
                    <opt.icon size={15} />
                    <span>{opt.label}</span>
                  </div>
                  {theme === opt.id && (
                    <span className="text-[10px] px-2 py-0.5 rounded-full bg-blue-500/15 text-blue-600 dark:text-blue-400 font-medium">
                      Active
                    </span>
                  )}
                </Command.Item>
              ))}
              <Command.Item
                onSelect={() => {
                  onOpenSettings();
                  onOpenChange(false);
                }}
                className="flex items-center gap-2.5 px-3 py-2 rounded-xl text-sm text-zinc-700 dark:text-zinc-200 cursor-pointer aria-selected:bg-blue-50 dark:aria-selected:bg-blue-500/15"
              >
                <Settings size={15} />
                <span>Open AI Engine Settings</span>
              </Command.Item>
            </Command.Group>
          </Command.List>
        </Command>
      </DialogContent>
    </Dialog>
  );
};
