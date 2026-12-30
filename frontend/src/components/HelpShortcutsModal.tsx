import { useEffect, useState } from "react";
import {
  X,
  Keyboard,
  BookOpen,
  HelpCircle,
  GitBranch,
  MessageSquare,
  Layers,
  ChevronDown,
  ChevronRight,
} from "lucide-react";

interface HelpShortcutsModalProps {
  open: boolean;
  onClose: () => void;
}

type HelpTab = "shortcuts" | "guide" | "faq";

const SHORTCUT_GROUPS = [
  {
    title: "Global",
    items: [
      { keys: ["?"], description: "Open Help & Shortcuts" },
      { keys: ["⌘", "K"], altKeys: ["Ctrl", "K"], description: "Open Command Palette" },
      { keys: ["Esc"], description: "Close modal, dropdown, or Code Map selection" },
    ],
  },
  {
    title: "Workspace Chat",
    items: [
      { keys: ["@"], description: "Attach repository file context" },
      { keys: ["↑", "↓"], description: "Navigate file mention suggestions" },
      { keys: ["Enter"], description: "Send message or select highlighted file" },
      { keys: ["Shift", "Enter"], description: "Insert a new line" },
    ],
  },
  {
    title: "Code Map",
    items: [
      { keys: ["Enter"], description: "Focus matching file in search" },
      { keys: ["Esc"], description: "Clear search or close node details" },
    ],
  },
];

const WORKFLOW_STEPS = [
  {
    step: "1",
    icon: GitBranch,
    title: "Load a Repository",
    description:
      "Paste any public GitHub repository URL or select a local project folder from your machine.",
  },
  {
    step: "2",
    icon: Layers,
    title: "Inspect Artifacts & Code Map",
    description:
      "Switch between Summary, interactive Code Map, README, Setup Guide, Tech Debt, and File Explorer.",
  },
  {
    step: "3",
    icon: MessageSquare,
    title: "Chat with File Context",
    description:
      "Type @filename in the chat composer or click Explain / Audit / Chat on any Code Map node.",
  },
];

const FAQ_ITEMS = [
  {
    q: "Where are my API keys, chats, and account data stored?",
    a: "Local folder parsing runs in your browser, while selected non-secret files are sent to the RepoAI server (and Groq or Google) for summaries and chat. Optional API keys (if you choose to remember them) and signed-in workspace sessions are saved in your browser's localStorage (or sessionStorage), and any own key is sent to the RepoAI server with each request and used only for that request without being stored there.",
  },
  {
    q: "Why did a GitHub repository fail to load?",
    a: "Only public GitHub repositories are accessible without authentication. If you hit GitHub's unauthenticated API rate limit, try again later or load the repository from a local folder.",
  },
  {
    q: "How do I delete my account and all saved data?",
    a: "Open your profile menu in the top-right corner and click Delete account. This immediately removes your account credentials and all saved workspace sessions.",
  },
];

export const HelpShortcutsModal = ({ open, onClose }: HelpShortcutsModalProps) => {
  const [activeTab, setActiveTab] = useState<HelpTab>("shortcuts");
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const tabs: { id: HelpTab; label: string; icon: typeof Keyboard }[] = [
    { id: "shortcuts", label: "Shortcuts", icon: Keyboard },
    { id: "guide", label: "How to Use", icon: BookOpen },
    { id: "faq", label: "FAQ", icon: HelpCircle },
  ];

  return (
    <div
      className="fixed inset-0 z-[130] flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-sm p-0 sm:p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="help-shortcuts-title"
    >
      <div
        className="w-full sm:max-w-lg max-h-[85dvh] flex flex-col rounded-t-2xl sm:rounded-2xl bg-[#fcfcfd] dark:bg-[#212124] border border-zinc-900/[0.09] dark:border-white/[0.09] shadow-2xl overflow-hidden pb-[env(safe-area-inset-bottom)] sm:pb-0"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-4 md:px-5 py-3 md:py-4 border-b border-zinc-900/[0.07] dark:border-white/[0.07] shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-blue-500/10 text-blue-600 dark:text-blue-400 flex items-center justify-center">
              <HelpCircle size={16} />
            </div>
            <div>
              <h2
                id="help-shortcuts-title"
                className="text-sm font-semibold text-zinc-900 dark:text-[#ececf1]"
              >
                Help & Shortcuts
              </h2>
              <p className="text-xs md:text-[11px] text-zinc-500 dark:text-zinc-400">
                Documentation, keyboard shortcuts, and answers
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Help & Shortcuts"
            className="w-11 h-11 md:w-auto md:h-auto md:p-1.5 flex items-center justify-center rounded-lg text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 hover:bg-zinc-900/[0.05] dark:hover:bg-white/[0.06] transition-colors"
          >
            <X size={16} />
          </button>
        </div>

        {/* Tabs */}
        <div className="px-4 md:px-5 pt-2 md:pt-3 flex items-center gap-1 border-b border-zinc-900/[0.06] dark:border-white/[0.06] shrink-0">
          {tabs.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border-b-2 -mb-px transition-colors ${
                  active
                    ? "border-blue-600 dark:border-blue-400 text-blue-600 dark:text-blue-400"
                    : "border-transparent text-zinc-500 dark:text-zinc-400 hover:text-zinc-800 dark:hover:text-zinc-200"
                }`}
              >
                <tab.icon size={13} />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        {/* Body */}
        <div className="max-h-[65vh] overflow-y-auto p-5">
          {activeTab === "shortcuts" && (
            <div className="space-y-4">
              {SHORTCUT_GROUPS.map((group) => (
                <div key={group.title} className="space-y-1.5">
                  <h3 className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400 dark:text-zinc-500">
                    {group.title}
                  </h3>
                  <div className="rounded-xl border border-zinc-900/[0.06] dark:border-white/[0.06] bg-zinc-900/[0.02] dark:bg-white/[0.02] divide-y divide-zinc-900/[0.05] dark:divide-white/[0.05]">
                    {group.items.map((item) => (
                      <div
                        key={item.description}
                        className="flex items-center justify-between gap-3 px-3 py-2 text-xs"
                      >
                        <span className="text-zinc-700 dark:text-zinc-300">
                          {item.description}
                        </span>
                        <div className="flex items-center gap-1 shrink-0">
                          {item.keys.map((k, idx) => (
                            <kbd
                              key={idx}
                              className="px-1.5 py-0.5 rounded-md bg-[#fcfcfd] dark:bg-[#18181b] border border-zinc-900/[0.1] dark:border-white/[0.1] text-[10px] font-mono text-zinc-600 dark:text-zinc-300 shadow-2xs"
                            >
                              {k}
                            </kbd>
                          ))}
                          {item.altKeys && (
                            <>
                              <span className="text-[10px] text-zinc-400 px-0.5">/</span>
                              {item.altKeys.map((k, idx) => (
                                <kbd
                                  key={idx}
                                  className="px-1.5 py-0.5 rounded-md bg-[#fcfcfd] dark:bg-[#18181b] border border-zinc-900/[0.1] dark:border-white/[0.1] text-[10px] font-mono text-zinc-600 dark:text-zinc-300 shadow-2xs"
                                >
                                  {k}
                                </kbd>
                              ))}
                            </>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}

          {activeTab === "guide" && (
            <div className="space-y-2.5">
              {WORKFLOW_STEPS.map((item) => (
                <div
                  key={item.step}
                  className="flex items-start gap-3 p-3 rounded-xl border border-zinc-900/[0.06] dark:border-white/[0.06] bg-zinc-900/[0.02] dark:bg-white/[0.02]"
                >
                  <div className="w-7 h-7 rounded-lg bg-blue-500/10 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0 mt-0.5">
                    <item.icon size={14} />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-zinc-900 dark:text-[#ececf1]">
                      {item.step}. {item.title}
                    </p>
                    <p className="text-[11px] text-zinc-500 dark:text-zinc-400 leading-relaxed mt-0.5">
                      {item.description}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}

          {activeTab === "faq" && (
            <div className="space-y-2">
              {FAQ_ITEMS.map((item, idx) => {
                const isOpen = openFaq === idx;
                return (
                  <div
                    key={item.q}
                    className="rounded-xl border border-zinc-900/[0.06] dark:border-white/[0.06] bg-zinc-900/[0.02] dark:bg-white/[0.02] overflow-hidden"
                  >
                    <button
                      type="button"
                      onClick={() => setOpenFaq(isOpen ? null : idx)}
                      className="w-full flex items-center justify-between gap-2 px-3.5 py-2.5 text-left text-xs font-medium text-zinc-900 dark:text-[#ececf1] hover:bg-zinc-900/[0.03] dark:hover:bg-white/[0.03] transition-colors"
                    >
                      <span>{item.q}</span>
                      {isOpen ? (
                        <ChevronDown size={14} className="text-zinc-400 shrink-0" />
                      ) : (
                        <ChevronRight size={14} className="text-zinc-400 shrink-0" />
                      )}
                    </button>
                    {isOpen && (
                      <div className="px-3.5 pb-3 text-[11px] text-zinc-500 dark:text-zinc-400 leading-relaxed border-t border-zinc-900/[0.05] dark:border-white/[0.05] pt-2">
                        {item.a}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
