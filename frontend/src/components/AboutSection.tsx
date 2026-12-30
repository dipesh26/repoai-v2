import { useState } from "react";
import { motion } from "framer-motion";
import {
  ShieldCheck,
  Network,
  Zap,
  Github,
  FolderOpen,
  Cpu,
  FileText,
  BookOpen,
  Bug,
  Check,
} from "lucide-react";

const pillars = [
  {
    icon: ShieldCheck,
    title: "Privacy-First & BYOK Ready",
    description:
      "Local folders are parsed in your browser, with selected non-secret files sent to the RepoAI server (and Groq or Google) for summaries and chat. Optional API keys are sent to the RepoAI server with each request and used only for that request—never stored there.",
  },
  {
    icon: Network,
    title: "Architecture-Level Context",
    description:
      "Maps file trees, module dependencies, and tech-debt signals instead of looking at isolated snippets.",
  },
  {
    icon: Zap,
    title: "Instant & Zero-Config",
    description:
      "Analyze any public GitHub repository or drop a local project folder in seconds with no backend setup.",
  },
];

type InspectorTab = "sources" | "artifacts" | "engines";

const INSPECTOR_CONTENT: Record<
  InspectorTab,
  { label: string; items: { icon: React.ElementType; title: string; detail: string }[] }
> = {
  sources: {
    label: "Sources",
    items: [
      {
        icon: Github,
        title: "Public GitHub Repositories",
        detail: "Fetches metadata, recursive file trees, package.json, and README via GitHub REST.",
      },
      {
        icon: FolderOpen,
        title: "Local Project Folders",
        detail: "Reads files in-browser via the File API and sends selected non-secret files to the RepoAI server for AI summaries and chat.",
      },
    ],
  },
  artifacts: {
    label: "Artifacts",
    items: [
      {
        icon: FileText,
        title: "Summary, README & Setup",
        detail: "Rendered Markdown with syntax-styled code blocks, raw view, and .md export.",
      },
      {
        icon: Bug,
        title: "Code Map & Tech Debt Audit",
        detail: "Interactive dependency graph and actionable checklist with one-click AI fixes.",
      },
    ],
  },
  engines: {
    label: "AI Engines",
    items: [
      {
        icon: Cpu,
        title: "Built-in Repo Synthesizer",
        detail: "Zero-config streaming responses grounded in your repository tree and @file mentions.",
      },
      {
        icon: BookOpen,
        title: "Bring Your Own Key (BYOK)",
        detail: "Plug in OpenAI GPT-4o-mini or Google Gemini 2.0 Flash anytime in Settings.",
      },
    ],
  },
};

export const AboutSection = () => {
  const [activeTab, setActiveTab] = useState<InspectorTab>("sources");

  return (
    <section id="about" className="py-12 md:py-24 px-4 md:px-6 bg-transparent">
      <div className="max-w-6xl mx-auto">
        <div className="grid lg:grid-cols-12 gap-8 md:gap-12 items-center">
          {/* Left Column: Editorial Copy & 3 Pillars */}
          <div className="lg:col-span-6 space-y-6 md:space-y-8 min-w-0">
            <div>
              <h2 className="text-2xl md:text-4xl font-semibold tracking-[-0.025em] mb-3 md:mb-4 text-zinc-900 dark:text-[#ececf1]">
                About{" "}
                <span className="bg-clip-text text-transparent bg-gradient-to-r from-blue-600 to-indigo-500 dark:from-blue-400 dark:to-indigo-400">
                  RepoAI
                </span>
              </h2>
              <p className="text-[15px] md:text-base text-zinc-600 dark:text-zinc-300 leading-relaxed">
                We built RepoAI to make codebase exploration effortless. Whether
                you&apos;re onboarding onto an unfamiliar repository, auditing tech debt,
                or mapping dependencies — RepoAI turns raw source trees into a calm,
                interactive workspace.
              </p>
            </div>

            <div className="space-y-3">
              {pillars.map((pillar) => {
                const Icon = pillar.icon;
                return (
                  <div
                    key={pillar.title}
                    className="p-3.5 md:p-4 rounded-2xl bg-[#fcfcfd] dark:bg-[#212124] border border-zinc-900/[0.08] dark:border-white/[0.08] shadow-sm flex items-start gap-3 md:gap-3.5 transition-colors hover:border-zinc-900/[0.15] dark:hover:border-white/[0.14]"
                  >
                    <div className="w-9 h-9 rounded-xl bg-blue-500/10 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0 mt-0.5">
                      <Icon size={17} />
                    </div>
                    <div className="min-w-0">
                      <h3 className="text-sm font-semibold text-zinc-900 dark:text-[#ececf1] mb-1">
                        {pillar.title}
                      </h3>
                      <p className="text-sm md:text-xs text-zinc-600 dark:text-zinc-300 leading-relaxed">
                        {pillar.description}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Right Column: Interactive Architecture & Privacy Bento Card */}
          <div className="lg:col-span-6 min-w-0">
            <div className="rounded-3xl bg-[#fcfcfd] dark:bg-[#212124] border border-zinc-900/[0.08] dark:border-white/[0.08] shadow-sm overflow-hidden">
              {/* Top Metrics Strip */}
              <div className="grid grid-cols-3 divide-x divide-zinc-900/[0.07] dark:divide-white/[0.07] border-b border-zinc-900/[0.07] dark:border-white/[0.07] bg-[#f5f5f7]/60 dark:bg-[#18181b]/60">
                <div className="p-3 md:p-4 text-center">
                  <div className="text-base md:text-lg font-semibold text-zinc-900 dark:text-[#ececf1] font-mono">
                    100%
                  </div>
                  <div className="text-xs md:text-[11px] text-zinc-600 dark:text-zinc-300">
                    Client-side local
                  </div>
                </div>
                <div className="p-3 md:p-4 text-center">
                  <div className="text-base md:text-lg font-semibold text-zinc-900 dark:text-[#ececf1] font-mono">
                    6 Views
                  </div>
                  <div className="text-xs md:text-[11px] text-zinc-600 dark:text-zinc-300">
                    Live artifacts
                  </div>
                </div>
                <div className="p-3 md:p-4 text-center">
                  <div className="text-base md:text-lg font-semibold text-zinc-900 dark:text-[#ececf1] font-mono">
                    BYOK
                  </div>
                  <div className="text-xs md:text-[11px] text-zinc-600 dark:text-zinc-300">
                    Optional AI keys
                  </div>
                </div>
              </div>

              {/* Interactive Tab Selector */}
              <div className="p-4 md:p-6 space-y-4 md:space-y-5">
                <div className="flex items-center gap-1 p-1 rounded-xl bg-[#f5f5f7] dark:bg-[#17171a] border border-zinc-900/[0.08] dark:border-white/[0.08] w-full sm:w-fit overflow-x-auto">
                  {(["sources", "artifacts", "engines"] as InspectorTab[]).map((tab) => {
                    const active = activeTab === tab;
                    return (
                      <button
                        key={tab}
                        type="button"
                        onClick={() => setActiveTab(tab)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                          active
                            ? "bg-[#fcfcfd] dark:bg-[#2a2a2e] text-zinc-900 dark:text-white shadow-sm"
                            : "text-zinc-500 dark:text-zinc-400 hover:text-zinc-800 dark:hover:text-zinc-200"
                        }`}
                      >
                        {INSPECTOR_CONTENT[tab].label}
                      </button>
                    );
                  })}
                </div>

                {/* Tab Body with subtle entrance transition */}
                <motion.div
                  key={activeTab}
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.2, ease: "easeOut" }}
                  className="space-y-3"
                >
                  {INSPECTOR_CONTENT[activeTab].items.map((item) => {
                    const ItemIcon = item.icon;
                    return (
                      <div
                        key={item.title}
                        className="p-4 rounded-2xl bg-[#f5f5f7] dark:bg-[#17171a] border border-zinc-900/[0.07] dark:border-white/[0.07] flex items-start gap-3"
                      >
                        <div className="w-8 h-8 rounded-lg bg-[#fcfcfd] dark:bg-[#212124] border border-zinc-900/[0.08] dark:border-white/[0.08] flex items-center justify-center text-blue-600 dark:text-blue-400 shrink-0">
                          <ItemIcon size={15} />
                        </div>
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-zinc-900 dark:text-[#ececf1] flex items-center gap-1.5 mb-1">
                            <span>{item.title}</span>
                            <Check size={12} className="text-emerald-500" />
                          </div>
                          <p className="text-xs text-zinc-500 dark:text-zinc-400 leading-relaxed">
                            {item.detail}
                          </p>
                        </div>
                      </div>
                    );
                  })}
                </motion.div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
