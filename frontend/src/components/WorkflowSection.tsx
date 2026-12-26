import { useState, useEffect } from "react";
import { motion } from "framer-motion";
import {
  GitBranch,
  Network,
  Layers,
  MessageSquare,
  FileCode,
  CheckCircle2,
  BookOpen,
  Bug,
  FileText,
  ChevronDown,
  ChevronRight,
  Cpu,
  ArrowUpRight,
} from "lucide-react";

const steps = [
  {
    id: 1,
    num: "01",
    title: "Connect Repository",
    description: "Paste any public GitHub URL, pick a sample repo, or upload a local folder.",
    icon: GitBranch,
  },
  {
    id: 2,
    num: "02",
    title: "Index & Map",
    description: "RepoAI scans the file tree, detects dependencies, and builds a Code Map.",
    icon: Network,
  },
  {
    id: 3,
    num: "03",
    title: "Inspect Artifacts",
    description: "Browse Summary, Code Map, README, Tech Debt, and source files side-by-side.",
    icon: Layers,
  },
  {
    id: 4,
    num: "04",
    title: "Chat with Context",
    description: "Stream answers with collapsible thinking steps and @file mentions.",
    icon: MessageSquare,
  },
];

const SAMPLE_TREE = [
  { path: "src/App.tsx", lang: "TSX", size: "1.2 KB" },
  { path: "src/hooks/useWorkspaceStore.ts", lang: "TS", size: "4.6 KB" },
  { path: "src/lib/repoAnalyzer.ts", lang: "TS", size: "8.4 KB" },
  { path: "package.json", lang: "JSON", size: "1.9 KB" },
];

export const WorkflowSection = () => {
  const [activeStep, setActiveStep] = useState(1);
  const [isPaused, setIsPaused] = useState(false);
  const [selectedFile, setSelectedFile] = useState(SAMPLE_TREE[0].path);
  const [previewTab, setPreviewTab] = useState<"Summary" | "README" | "Tech Debt">("Summary");
  const [thinkingOpen, setThinkingOpen] = useState(true);

  useEffect(() => {
    if (isPaused) return;
    const timer = setInterval(() => {
      setActiveStep((prev) => (prev === 4 ? 1 : prev + 1));
    }, 4000);
    return () => clearInterval(timer);
  }, [isPaused]);

  return (
    <section id="workflow" className="py-12 md:py-24 px-4 md:px-6 bg-transparent">
      <div className="max-w-6xl mx-auto">
        {/* Section Heading */}
        <div className="text-center mb-8 md:mb-14">
          <h2 className="text-2xl md:text-4xl font-semibold tracking-[-0.025em] mb-2 md:mb-3 text-zinc-900 dark:text-[#ececf1]">
            How RepoAI works
          </h2>
          <p className="text-[15px] md:text-base text-zinc-600 dark:text-zinc-300 max-w-xl mx-auto">
            Click any step below to preview the workspace flow.
          </p>
        </div>

        {/* Clean 2-Column Interactive Showcase */}
        <div
          onMouseEnter={() => setIsPaused(true)}
          onMouseLeave={() => setIsPaused(false)}
          className="grid lg:grid-cols-12 gap-4 md:gap-6 items-stretch"
        >
          {/* Left: 4 Calm Clickable Steps */}
          <div className="lg:col-span-5 flex flex-col gap-2 md:gap-2.5 min-w-0">
            {steps.map((step) => {
              const Icon = step.icon;
              const isActive = activeStep === step.id;

              return (
                <button
                  key={step.id}
                  type="button"
                  onClick={() => setActiveStep(step.id)}
                  className={`w-full text-left p-3.5 md:p-4 rounded-2xl border transition-colors duration-200 flex items-start gap-3 md:gap-3.5 min-h-[44px] ${isActive
                    ? "bg-[#fcfcfd] dark:bg-[#212124] border-zinc-900/[0.14] dark:border-white/[0.14] shadow-sm"
                    : "bg-transparent border-transparent hover:bg-[#fcfcfd]/60 dark:hover:bg-[#212124]/50 hover:border-zinc-900/[0.06] dark:hover:border-white/[0.06]"
                    }`}
                >
                  <div
                    className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 mt-0.5 transition-colors ${isActive
                      ? "bg-blue-600 text-white"
                      : "bg-[#ededf0] dark:bg-[#2a2a2e] text-zinc-600 dark:text-zinc-300"
                      }`}
                  >
                    <Icon size={17} />
                  </div>

                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2 mb-0.5">
                      <span
                        className={`text-sm font-semibold ${isActive
                          ? "text-zinc-900 dark:text-[#ececf1]"
                          : "text-zinc-800 dark:text-zinc-200"
                          }`}
                      >
                        {step.title}
                      </span>
                      <span className="text-xs font-mono text-zinc-500 dark:text-zinc-400">
                        {step.num}
                      </span>
                    </div>
                    <p className="text-sm md:text-xs text-zinc-600 dark:text-zinc-300 leading-relaxed">
                      {step.description}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Right: Interactive Preview Window */}
          <div className="lg:col-span-7 min-w-0 rounded-2xl bg-[#fcfcfd] dark:bg-[#212124] border border-zinc-900/[0.08] dark:border-white/[0.08] shadow-sm flex flex-col overflow-hidden min-h-[280px] md:min-h-[340px]">
            {/* Window Top Bar */}
            <div className="px-4 py-3 border-b border-zinc-900/[0.07] dark:border-white/[0.07] bg-[#f5f5f7]/70 dark:bg-[#18181b]/70 flex items-center justify-between">
              <span className="text-xs font-mono text-zinc-500 dark:text-zinc-400">
                Step {steps[activeStep - 1].num} — {steps[activeStep - 1].title}
              </span>
              <span className="text-[11px] text-zinc-400 dark:text-zinc-500">
                Interactive preview
              </span>
            </div>

            {/* Preview Content */}
            <motion.div
              key={activeStep}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.22, ease: "easeOut" }}
              className="flex-1 p-6 flex flex-col justify-center"
            >
              {activeStep === 1 && (
                <div className="space-y-4 max-w-md mx-auto w-full">
                  <div className="flex items-center justify-between px-3.5 py-2.5 rounded-xl bg-[#f5f5f7] dark:bg-[#17171a] border border-zinc-900/[0.08] dark:border-white/[0.08]">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <GitBranch size={15} className="text-blue-500 shrink-0" />
                      <span className="text-xs font-mono text-zinc-800 dark:text-zinc-200 truncate">
                        https://github.com/facebook/react
                      </span>
                    </div>
                    <span className="px-2.5 py-1 rounded-lg bg-blue-600 text-white text-[11px] font-medium shrink-0">
                      Analyze
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-2 justify-center">
                    {["facebook/react", "shadcn-ui/ui", "tailwindlabs/tailwindcss"].map((repo) => (
                      <span
                        key={repo}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-mono bg-[#f5f5f7] dark:bg-[#2a2a2e] text-zinc-600 dark:text-zinc-300 border border-zinc-900/[0.07] dark:border-white/[0.08]"
                      >
                        {repo}
                        <ArrowUpRight size={11} className="opacity-60" />
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {activeStep === 2 && (
                <div className="space-y-2 max-w-md mx-auto w-full">
                  <div className="text-xs font-medium text-zinc-500 dark:text-zinc-400 mb-2">
                    Click a file to inspect its indexed metadata:
                  </div>
                  {SAMPLE_TREE.map((item) => {
                    const selected = selectedFile === item.path;
                    return (
                      <button
                        key={item.path}
                        type="button"
                        onClick={() => setSelectedFile(item.path)}
                        className={`w-full flex items-center justify-between px-3 py-2 rounded-xl border text-xs font-mono transition-colors ${selected
                          ? "bg-blue-50/70 dark:bg-blue-500/10 border-blue-500/30 text-blue-600 dark:text-blue-400"
                          : "bg-[#f5f5f7] dark:bg-[#17171a] border-zinc-900/[0.06] dark:border-white/[0.06] text-zinc-700 dark:text-zinc-300 hover:border-zinc-900/[0.15] dark:hover:border-white/[0.15]"
                          }`}
                      >
                        <span className="flex items-center gap-2 truncate">
                          <FileCode size={13} className="shrink-0" />
                          <span className="truncate">{item.path}</span>
                        </span>
                        <span className="text-[11px] opacity-70 shrink-0 ml-2">
                          {item.lang} · {item.size}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}

              {activeStep === 3 && (
                <div className="space-y-4 max-w-lg mx-auto w-full">
                  <div className="flex items-center gap-1 p-1 rounded-xl bg-[#f5f5f7] dark:bg-[#17171a] border border-zinc-900/[0.08] dark:border-white/[0.08] w-fit">
                    {(["Summary", "README", "Tech Debt"] as const).map((tab) => {
                      const active = previewTab === tab;
                      const TabIcon = tab === "Summary" ? FileText : tab === "README" ? BookOpen : Bug;
                      return (
                        <button
                          key={tab}
                          type="button"
                          onClick={() => setPreviewTab(tab)}
                          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${active
                            ? "bg-[#fcfcfd] dark:bg-[#2a2a2e] text-zinc-900 dark:text-white shadow-sm"
                            : "text-zinc-500 dark:text-zinc-400 hover:text-zinc-800 dark:hover:text-zinc-200"
                            }`}
                        >
                          <TabIcon size={12} />
                          {tab}
                        </button>
                      );
                    })}
                  </div>

                  <div className="p-4 rounded-xl bg-[#f5f5f7] dark:bg-[#17171a] border border-zinc-900/[0.08] dark:border-white/[0.08] text-xs text-zinc-600 dark:text-zinc-300 leading-relaxed space-y-1.5">
                    {previewTab === "Summary" && (
                      <>
                        <div className="font-semibold text-zinc-900 dark:text-white">
                          Architecture & Overview
                        </div>
                        <p>
                          Modular React + TypeScript application with 247 indexed files, 42 components, and a 26-node dependency graph.
                        </p>
                      </>
                    )}
                    {previewTab === "README" && (
                      <>
                        <div className="font-semibold text-zinc-900 dark:text-white">
                          Generated README.md
                        </div>
                        <p className="font-mono text-[11px] text-zinc-500 dark:text-zinc-400">
                          npm install && npm run dev — Ready to copy or download as .md
                        </p>
                      </>
                    )}
                    {previewTab === "Tech Debt" && (
                      <div className="flex items-start gap-2">
                        <CheckCircle2 size={15} className="text-emerald-500 shrink-0 mt-0.5" />
                        <span>
                          Interactive checklist with Critical, Warning, and Info severity filters + one-click AI fix prompts.
                        </span>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {activeStep === 4 && (
                <div className="space-y-3 max-w-lg mx-auto w-full">
                  <div className="flex justify-end">
                    <div className="px-3.5 py-2 rounded-2xl rounded-br-sm bg-blue-600 text-white text-xs flex items-center gap-2">
                      <span className="px-1.5 py-0.5 rounded bg-white/15 font-mono text-[10px]">
                        @src/App.tsx
                      </span>
                      <span>Explain the routing setup</span>
                    </div>
                  </div>

                  <div className="p-4 rounded-xl bg-[#f5f5f7] dark:bg-[#17171a] border border-zinc-900/[0.08] dark:border-white/[0.08] space-y-2">
                    <button
                      type="button"
                      onClick={() => setThinkingOpen(!thinkingOpen)}
                      className="inline-flex items-center gap-1.5 text-[11px] font-medium text-zinc-500 dark:text-zinc-400 hover:text-zinc-800 dark:hover:text-zinc-200"
                    >
                      <Cpu size={12} className="text-blue-500" />
                      <span>Thought process (2 steps)</span>
                      {thinkingOpen ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
                    </button>

                    {thinkingOpen && (
                      <div className="pl-3 border-l border-zinc-300 dark:border-zinc-700 text-[11px] font-mono text-zinc-500 dark:text-zinc-400 space-y-0.5">
                        <div>• Indexed src/App.tsx</div>
                        <div>• Checked BrowserRouter & QueryClientProvider</div>
                      </div>
                    )}

                    <p className="text-xs text-zinc-700 dark:text-zinc-300 leading-relaxed pt-1">
                      <code className="px-1 py-0.5 rounded bg-zinc-200/80 dark:bg-zinc-800 font-mono text-blue-600 dark:text-blue-400">
                        App.tsx
                      </code>{" "}
                      configures React Query, tooltips, and client-side routing via{" "}
                      <code className="px-1 py-0.5 rounded bg-zinc-200/80 dark:bg-zinc-800 font-mono">
                        BrowserRouter
                      </code>.
                    </p>
                  </div>
                </div>
              )}
            </motion.div>
          </div>
        </div>
      </div>
    </section>
  );
};
