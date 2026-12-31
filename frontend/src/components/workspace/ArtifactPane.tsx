import { useState, useEffect, useMemo, useRef } from "react";
import {
  FileText,
  Network,
  BookOpen,
  Terminal,
  Bug,
  FolderTree,
  Copy,
  Check,
  Download,
  Code2,
  Eye,
  PanelRightClose,
  FileCode,
  Sparkles,
  CheckCircle2,
  Circle,
  Search,
  Star,
  GitBranch,
  GitCommit,
  Folder,
  FolderOpen,
  Package,
  ArrowRight,
  Loader2,
  ChevronDown,
  ChevronRight,
  X,
  WrapText,
} from "lucide-react";
import { AnalyzedRepo, fetchGitHubFileContent } from "@/lib/repoAnalyzer";
import {
  AI_SETTINGS_EVENT,
  generateLocalFolderSummary,
  generateRepoSummaryInsights,
  LocalSummaryError,
  RepoSummaryInsights,
} from "@/lib/aiClient";
import { ArtifactTabId } from "@/hooks/useWorkspaceStore";
import { DependencyGraph } from "@/components/DependencyGraph";
import { MarkdownRenderer } from "./MarkdownRenderer";
import { toast } from "sonner";

interface ArtifactPaneProps {
  repo: AnalyzedRepo;
  activeTab: ArtifactTabId;
  onTabChange: (tab: ArtifactTabId) => void;
  onClose?: () => void;
  onUpdateRepo?: (updated: AnalyzedRepo) => void;
  onOpenSettings?: () => void;
  onNodeAction: (nodeId: string, action: "explain" | "fix" | "chat") => void;
  onToggleTechDebt: (debtId: string) => void;
  onAskAboutFile: (filePath: string) => void;
  fileTarget?: { path: string; line?: number; endLine?: number; seq: number } | null;
}

const TABS: { id: ArtifactTabId; label: string; icon: React.ElementType }[] = [
  { id: "summarize", label: "Summary", icon: FileText },
  { id: "visualize", label: "Code Map", icon: Network },
  { id: "readme", label: "README", icon: BookOpen },
  { id: "setup", label: "Setup", icon: Terminal },
  { id: "techdebt", label: "Tech Debt", icon: Bug },
  { id: "files", label: "Files", icon: FolderTree },
];

function renderInlineCode(text: string): React.ReactNode {
  const parts = text.split(/(`[^`]+`)/g);
  return parts.map((part, idx) => {
    if (part.startsWith("`") && part.endsWith("`") && part.length >= 2) {
      return (
        <code
          key={idx}
          className="px-1.5 py-0.5 rounded bg-zinc-900/[0.06] dark:bg-white/[0.08] font-mono text-[13px] md:text-[12px] text-zinc-900 dark:text-[#ececf1]"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    return part;
  });
}

// Flat colors only, no purple gradients
const LANG_FLAT_COLORS = [
  "bg-blue-600",
  "bg-emerald-600",
  "bg-amber-500",
  "bg-cyan-600",
  "bg-rose-500",
  "bg-zinc-500",
];

export const ArtifactPane = ({
  repo,
  activeTab,
  onTabChange,
  onClose,
  onUpdateRepo,
  onOpenSettings,
  onNodeAction,
  onToggleTechDebt,
  onAskAboutFile,
  fileTarget,
}: ArtifactPaneProps) => {
  const [viewMode, setViewMode] = useState<"rendered" | "raw">("rendered");
  const [copied, setCopied] = useState(false);
  const [copiedFile, setCopiedFile] = useState(false);
  const [fileSearch, setFileSearch] = useState("");
  const [selectedFile, setSelectedFile] = useState<string | null>(null);
  const [filePreview, setFilePreview] = useState<string>("");
  const [loadingFile, setLoadingFile] = useState(false);
  const [highlightLine, setHighlightLine] = useState<number | null>(null);
  const [highlightEndLine, setHighlightEndLine] = useState<number | null>(null);
  const [wrapLines, setWrapLines] = useState(true);
  const [expandedFolders, setExpandedFolders] = useState<Record<string, boolean>>({ src: true });
  const [debtFilter, setDebtFilter] = useState<"all" | "critical" | "warning" | "info">("all");
  const [expandedDebtIds, setExpandedDebtIds] = useState<Record<string, boolean>>({});
  const [showAllDebtFiles, setShowAllDebtFiles] = useState<Record<string, boolean>>({});

  // Summary & Setup tab interactive states
  const [insights, setInsights] = useState<RepoSummaryInsights | null>(null);
  const [loadingInsights, setLoadingInsights] = useState(false);
  const [insightsError, setInsightsError] = useState<string | null>(null);
  const [insightsErrorCode, setInsightsErrorCode] = useState<string | null>(null);
  const [loadingLocalSummary, setLoadingLocalSummary] = useState(false);
  const [localSummaryError, setLocalSummaryError] = useState<{
    message: string;
    status?: number;
    code?: string;
  } | null>(null);
  const [settingsVersion, setSettingsVersion] = useState(0);
  const [selectedPackage, setSelectedPackage] = useState<string | null>(null);
  const [checkedSetupSteps, setCheckedSetupSteps] = useState<Record<string, boolean>>(() => {
    try {
      const raw = localStorage.getItem("repoai-setup-steps-v1");
      return raw ? (JSON.parse(raw) as Record<string, boolean>) : {};
    } catch {
      return {};
    }
  });
  const [setupOs, setSetupOs] = useState<"windows" | "mac">("windows");
  const tabRefs = useRef<Record<string, HTMLButtonElement | null>>({});

  useEffect(() => {
    tabRefs.current[activeTab]?.scrollIntoView({
      behavior: "smooth",
      inline: "nearest",
      block: "nearest",
    });
  }, [activeTab]);

  useEffect(() => {
    try {
      localStorage.setItem("repoai-setup-steps-v1", JSON.stringify(checkedSetupSteps));
    } catch {
      // ignore storage errors
    }
  }, [checkedSetupSteps]);

  useEffect(() => {
    const sync = () => {
      setSettingsVersion((v) => v + 1);
    };
    window.addEventListener(AI_SETTINGS_EVENT, sync);
    return () => window.removeEventListener(AI_SETTINGS_EVENT, sync);
  }, []);

  const repoIdentityKey = `${repo.id}:${repo.analyzedAt}`;

  useEffect(() => {
    setSelectedFile(null);
    setFilePreview("");
    setFileSearch("");
    setHighlightLine(null);
    setHighlightEndLine(null);
    setExpandedFolders({ src: true });
    setSelectedPackage(null);
    setLoadingLocalSummary(false);
    setLocalSummaryError(null);
  }, [repoIdentityKey]);

  useEffect(() => {
    if (!fileTarget?.path) return;
    void handleSelectFile(fileTarget.path, fileTarget.line, fileTarget.endLine);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fileTarget]);

  useEffect(() => {
    const controller = new AbortController();

    if (repo.insights) {
      setInsights(repo.insights);
      setInsightsError(null);
      setInsightsErrorCode(null);
      setLoadingInsights(false);
      return () => controller.abort();
    }

    if (repo.insightsError) {
      setInsights(null);
      setInsightsError(repo.insightsError);
      setInsightsErrorCode(repo.insightsErrorCode || null);
      setLoadingInsights(false);
      return () => controller.abort();
    }

    if (repo.source === "github") {
      setInsights(null);
      setInsightsError(null);
      setInsightsErrorCode(null);
      setLoadingInsights(true);
      return () => controller.abort();
    }

    if (
      repo.source === "local" &&
      repo.files.some((f) => typeof f.content === "string" && f.content.length > 0)
    ) {
      setInsights(null);
      setInsightsError(null);
      setInsightsErrorCode(null);
      setLoadingInsights(true);
      return () => controller.abort();
    }

    setInsights(null);
    setInsightsError(null);
    setInsightsErrorCode(null);
    setLoadingInsights(true);

    generateRepoSummaryInsights(repo, controller.signal)
      .then((res) => {
        if (!controller.signal.aborted) {
          setInsights(res);
          setLoadingInsights(false);
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setInsightsError("AI overview unavailable");
          setLoadingInsights(false);
        }
      });

    return () => controller.abort();
  }, [repo, settingsVersion]);

  const generatedReadme = (insights?.generatedReadme || repo.insights?.generatedReadme || "").trim();
  const isGeneratedReadme = generatedReadme.length > 0;
  const effectiveReadme = isGeneratedReadme ? generatedReadme : repo.artifacts.readme;

  const currentMarkdown =
    activeTab === "summarize"
      ? repo.artifacts.summarize
      : activeTab === "readme"
        ? effectiveReadme
        : activeTab === "setup"
          ? repo.artifacts.setup
          : "";

  const runLocalSummary = async () => {
    setLoadingLocalSummary(true);
    setLocalSummaryError(null);
    try {
      const result = await generateLocalFolderSummary(repo);
      const readmeEvidence =
        repo.files.find((f) => f.name.toLowerCase() === "readme.md")?.path ||
        repo.files[0]?.path ||
        "repository";
      const nextInsights: RepoSummaryInsights = {
        ...(insights || repo.insights || { claims: [], folderDescriptions: {}, modelLabel: "" }),
        summary: result.summary,
        claims: result.summary.map((s) => ({
          text: `${s.title}: ${s.items.join(" ")}`,
          evidence: readmeEvidence,
        })),
        modelLabel: "",
        ...((!repo.hasReadme || result.readmeIsShort) && result.readme
          ? { generatedReadme: result.readme }
          : {}),
      };
      setInsights(nextInsights);
      setInsightsError(null);
      setInsightsErrorCode(null);
      onUpdateRepo?.({
        ...repo,
        insights: nextInsights,
        insightsError: undefined,
        insightsErrorCode: undefined,
      });
    } catch (err) {
      const status = err instanceof LocalSummaryError ? err.status : undefined;
      const code = err instanceof LocalSummaryError ? err.code : undefined;
      const message =
        err instanceof Error && err.message
          ? err.message
          : "Summary could not be generated. Try again shortly.";
      setLocalSummaryError({ message, status, code });
      setInsightsErrorCode(code || null);
      onUpdateRepo?.({
        ...repo,
        insightsError: message,
        insightsErrorCode: code,
      });
    } finally {
      setLoadingLocalSummary(false);
    }
  };

  const handleCopy = () => {
    if (!currentMarkdown) return;
    navigator.clipboard.writeText(currentMarkdown);
    setCopied(true);
    toast.success("Copied to clipboard");
    setTimeout(() => setCopied(false), 1800);
  };

  const handleCopyFile = () => {
    if (!filePreview) return;
    navigator.clipboard.writeText(filePreview);
    setCopiedFile(true);
    toast.success("Copied file contents");
    setTimeout(() => setCopiedFile(false), 1800);
  };

  const handleDownload = () => {
    if (!currentMarkdown) return;
    const filename =
      activeTab === "readme"
        ? "README.md"
        : activeTab === "setup"
          ? "SETUP.md"
          : `${repo.name}-${activeTab}.md`;
    const blob = new Blob([currentMarkdown], { type: "text/markdown" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    toast.success(`Downloaded ${filename}`);
  };

  const handleSelectFile = async (path: string, line?: number, endLine?: number) => {
    setSelectedFile(path);
    setHighlightLine(line ?? null);
    setHighlightEndLine(endLine ?? line ?? null);
    setLoadingFile(true);
    const content = await fetchGitHubFileContent(repo, path);
    setFilePreview(content);
    setLoadingFile(false);
    if (line) {
      setTimeout(() => {
        document
          .getElementById(`file-line-${line}`)
          ?.scrollIntoView({ behavior: "smooth", block: "center" });
      }, 60);
    }
  };

  const handleOpenFileInTab = (path: string, line?: number) => {
    onTabChange("files");
    handleSelectFile(path, line);
  };

  const filteredFiles = useMemo(
    () =>
      repo.files.filter((f) =>
        f.path.toLowerCase().includes(fileSearch.trim().toLowerCase())
      ),
    [repo.files, fileSearch]
  );

  interface FileTreeNode {
    name: string;
    path: string;
    isDir: boolean;
    size: number;
    children: FileTreeNode[];
  }

  const fileTree = useMemo(() => {
    const root: FileTreeNode[] = [];
    const dirMap = new Map<string, FileTreeNode>();

    const getOrCreateDir = (dirPath: string, name: string, parentList: FileTreeNode[]): FileTreeNode => {
      const existing = dirMap.get(dirPath);
      if (existing) return existing;
      const node: FileTreeNode = { name, path: dirPath, isDir: true, size: 0, children: [] };
      dirMap.set(dirPath, node);
      parentList.push(node);
      return node;
    };

    for (const file of filteredFiles) {
      const parts = file.path.split("/").filter(Boolean);
      let currentList = root;
      let accPath = "";
      for (let idx = 0; idx < parts.length; idx++) {
        const part = parts[idx];
        accPath = accPath ? `${accPath}/${part}` : part;
        const isLast = idx === parts.length - 1;
        if (isLast) {
          currentList.push({
            name: part,
            path: file.path,
            isDir: false,
            size: file.size || 0,
            children: [],
          });
        } else {
          const dirNode = getOrCreateDir(accPath, part, currentList);
          currentList = dirNode.children;
        }
      }
    }

    const sortNodes = (nodes: FileTreeNode[]) => {
      nodes.sort((a, b) => {
        if (a.isDir !== b.isDir) return a.isDir ? -1 : 1;
        return a.name.localeCompare(b.name);
      });
      nodes.forEach((n) => {
        if (n.isDir) sortNodes(n.children);
      });
    };
    sortNodes(root);
    return root;
  }, [filteredFiles]);

  const isSearchingFiles = fileSearch.trim().length > 0;

  const renderTreeNodes = (nodes: FileTreeNode[], depth = 0): React.ReactNode =>
    nodes.map((node) => {
      if (node.isDir) {
        const isOpen = isSearchingFiles || Boolean(expandedFolders[node.path]);
        return (
          <div key={node.path}>
            <button
              type="button"
              onClick={() =>
                setExpandedFolders((prev) => ({ ...prev, [node.path]: !isOpen }))
              }
              style={{ paddingLeft: `${8 + depth * 12}px` }}
              className="w-full flex items-center gap-1.5 pr-2 py-1 rounded-lg text-left text-xs text-zinc-700 dark:text-zinc-300 hover:bg-zinc-200/50 dark:hover:bg-white/[0.05] transition-colors"
            >
              {isOpen ? (
                <ChevronDown size={12} className="text-zinc-400 shrink-0" />
              ) : (
                <ChevronRight size={12} className="text-zinc-400 shrink-0" />
              )}
              {isOpen ? (
                <FolderOpen size={13} className="text-blue-500 shrink-0" />
              ) : (
                <Folder size={13} className="text-zinc-400 shrink-0" />
              )}
              <span className="truncate font-medium">{node.name}</span>
            </button>
            {isOpen && <div>{renderTreeNodes(node.children, depth + 1)}</div>}
          </div>
        );
      }

      const isSelected = selectedFile === node.path;
      return (
        <button
          key={node.path}
          type="button"
          onClick={() => handleSelectFile(node.path)}
          style={{ paddingLeft: `${22 + depth * 12}px` }}
          className={`w-full flex items-center justify-between gap-2 pr-2 py-1 rounded-lg text-left text-xs font-mono transition-colors ${isSelected
            ? "bg-[#fcfcfd] dark:bg-[#2a2a2e] text-blue-600 dark:text-blue-400 shadow-sm border border-zinc-900/[0.06] dark:border-white/[0.08]"
            : "text-zinc-600 dark:text-zinc-400 hover:bg-zinc-200/50 dark:hover:bg-white/[0.05] border border-transparent"
            }`}
        >
          <span className="flex items-center gap-1.5 min-w-0">
            <FileCode size={12} className="shrink-0 opacity-70" />
            <span className="truncate">{node.name}</span>
          </span>
          {node.size > 0 && (
            <span className="text-[10px] text-zinc-400 shrink-0 tabular-nums">
              {node.size > 1024 ? `${(node.size / 1024).toFixed(1)}K` : `${node.size}B`}
            </span>
          )}
        </button>
      );
    });

  const totalDebtCount = repo.techDebtItems.length;
  const filteredDebt =
    debtFilter === "all"
      ? repo.techDebtItems
      : repo.techDebtItems.filter((item) => item.severity === debtFilter);

  const languageBreakdown = repo.languageBreakdown || [];
  const topFolders = repo.topFolders || [];
  const startHere = repo.startHere || [];
  const mainPackages = repo.mainPackages || [];
  const dependencies = repo.dependencies || [];
  const mainLanguage = repo.mainLanguage || repo.language || "Unknown";

  const activePackageObj = mainPackages.find((p) => p.name === selectedPackage) || null;

  return (
    <div className="h-full min-h-0 flex flex-col bg-[#fcfcfd] dark:bg-[#212124] border-l border-zinc-900/[0.08] dark:border-white/[0.08] overflow-hidden">
      {/* Artifact Header & Scrollable Single-Line Tabs */}
      <div className="sticky top-0 z-10 px-3 py-2 border-b border-zinc-900/[0.08] dark:border-white/[0.08] bg-[#f5f5f7]/95 dark:bg-[#18181b]/95 backdrop-blur-md flex items-center justify-between gap-2 shrink-0">
        <div className="relative flex-1 min-w-0">
          <div
            onWheel={(e) => {
              if (e.deltaY !== 0) {
                e.currentTarget.scrollLeft += e.deltaY;
              }
            }}
            className="flex items-center gap-0.5 p-1 rounded-xl bg-[#ededf0]/90 dark:bg-[#141416] border border-zinc-900/[0.07] dark:border-white/[0.07] overflow-x-auto snap-x snap-mandatory [scrollbar-width:none] [&::-webkit-scrollbar]:hidden md:[scrollbar-width:thin] pr-7 md:pr-1"
          >
            {TABS.map((tab) => {
              const Icon = tab.icon;
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  ref={(el) => {
                    tabRefs.current[tab.id] = el;
                  }}
                  type="button"
                  onClick={() => onTabChange(tab.id)}
                  title={tab.label}
                  className={`shrink-0 snap-start flex items-center justify-center gap-1.5 md:gap-1 px-3 md:px-2 min-h-[44px] md:min-h-0 py-2 md:py-1.5 rounded-lg text-[13px] md:text-[11px] font-medium whitespace-nowrap transition-colors ${active
                    ? "bg-[#fcfcfd] dark:bg-[#2a2a2e] text-zinc-900 dark:text-[#ececf1] shadow-sm"
                    : "text-zinc-600 dark:text-zinc-300 hover:text-zinc-900 dark:hover:text-white"
                    }`}
                >
                  <Icon size={13} className={active ? "text-blue-500 shrink-0 md:w-3 md:h-3" : "shrink-0 md:w-3 md:h-3"} />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>
          <div className="pointer-events-none absolute right-0 top-0 bottom-0 w-7 rounded-r-xl bg-gradient-to-l from-[#ededf0] dark:from-[#141416] to-transparent md:hidden" />
        </div>

        {onClose && (
          <button
            type="button"
            onClick={onClose}
            title="Collapse Artifacts Pane"
            aria-label="Collapse Artifacts Pane"
            className="p-1.5 rounded-lg text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-200/60 dark:hover:bg-white/[0.07] transition-colors shrink-0"
          >
            <PanelRightClose size={16} />
          </button>
        )}
      </div>

      {/* Artifact Body */}
      <div className="flex-1 overflow-hidden relative">
        {activeTab === "visualize" ? (
          <div className="w-full h-full bg-[#f5f5f7] dark:bg-[#18181b] relative">
            <DependencyGraph
              data={repo.graphData}
              onNodeAction={onNodeAction}
              onOpenFile={handleOpenFileInTab}
            />
          </div>
        ) : activeTab === "files" ? (
          <div className="h-full min-h-0 flex flex-col md:flex-row">
            {/* Folder Tree */}
            <div className={`w-full md:w-64 border-b md:border-b-0 md:border-r border-zinc-900/[0.08] dark:border-white/[0.08] flex flex-col min-h-0 bg-[#f5f5f7]/50 dark:bg-[#18181b]/50 ${selectedFile ? "h-2/5 md:h-full" : "h-full"}`}>
              <div className="p-2.5 border-b border-zinc-900/[0.07] dark:border-white/[0.07]">
                <div className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-[#fcfcfd] dark:bg-[#141416] border border-zinc-900/[0.08] dark:border-white/[0.08]">
                  <Search size={13} className="text-zinc-400 shrink-0" />
                  <input
                    type="text"
                    value={fileSearch}
                    onChange={(e) => setFileSearch(e.target.value)}
                    placeholder={`Filter ${repo.files.length} indexed files...`}
                    aria-label="Filter repository files"
                    className="w-full bg-transparent text-xs text-zinc-800 dark:text-zinc-200 placeholder:text-zinc-400 focus:outline-none"
                  />
                  {fileSearch && (
                    <button
                      type="button"
                      onClick={() => setFileSearch("")}
                      aria-label="Clear file filter"
                      className="text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200"
                    >
                      <X size={12} />
                    </button>
                  )}
                </div>
                {(repo.treeTruncated || repo.totalFiles > repo.files.length) && (
                  <div className="mt-1.5 px-1 text-[10px] text-amber-700 dark:text-amber-400">
                    Showing {repo.files.length.toLocaleString()} of {repo.totalFiles.toLocaleString()} files
                    {repo.treeTruncated ? " (GitHub tree truncated)" : " (tree capped at 500)"}
                  </div>
                )}
              </div>
              <div className="flex-1 overflow-y-auto p-1.5 space-y-0.5">
                {fileTree.length > 0 ? (
                  renderTreeNodes(fileTree)
                ) : (
                  <div className="px-3 py-6 text-center text-xs text-zinc-400">
                    No files match &ldquo;{fileSearch}&rdquo;
                  </div>
                )}
              </div>
            </div>

            {/* File Content Preview */}
            <div className={`flex-1 flex flex-col min-w-0 min-h-0 bg-[#f5f5f7] dark:bg-[#141416] overflow-hidden ${selectedFile ? "h-3/5 md:h-full" : "hidden md:flex md:h-full"}`}>
              {selectedFile ? (() => {
                const selectedFileMeta = repo.files.find((f) => f.path === selectedFile);
                const previewLines = filePreview ? filePreview.split("\n") : [];

                return (
                  <>
                    <div className="px-4 py-2 border-b border-zinc-900/[0.08] dark:border-white/[0.08] flex items-center justify-between gap-2 bg-[#fcfcfd]/80 dark:bg-[#212124]/80">
                      <div className="min-w-0 flex items-center gap-2">
                        <span
                          title={selectedFile}
                          className="text-xs font-mono text-zinc-800 dark:text-zinc-200 truncate"
                        >
                          {selectedFile}
                        </span>
                        {!loadingFile && filePreview && (
                          <span className="hidden sm:inline text-[11px] font-mono text-zinc-400 shrink-0">
                            {previewLines.length} lines
                            {selectedFileMeta?.size
                              ? ` • ${selectedFileMeta.size > 1024
                                ? `${(selectedFileMeta.size / 1024).toFixed(1)} KB`
                                : `${selectedFileMeta.size} B`
                              }`
                              : ""}
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => setWrapLines(!wrapLines)}
                          title={wrapLines ? "Disable line wrap" : "Wrap lines"}
                          aria-label={wrapLines ? "Disable line wrap" : "Wrap lines"}
                          className={`p-1.5 rounded-lg transition-colors ${wrapLines
                            ? "bg-zinc-200/70 dark:bg-white/[0.1] text-zinc-900 dark:text-white"
                            : "text-zinc-500 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-200/60 dark:hover:bg-white/[0.08]"
                            }`}
                        >
                          <WrapText size={13} />
                        </button>
                        <button
                          type="button"
                          onClick={handleCopyFile}
                          title="Copy file content"
                          aria-label="Copy file content"
                          className="p-1.5 rounded-lg text-zinc-500 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-200/60 dark:hover:bg-white/[0.08] transition-colors"
                        >
                          {copiedFile ? <Check size={13} className="text-emerald-500" /> : <Copy size={13} />}
                        </button>
                        <button
                          type="button"
                          onClick={() => onAskAboutFile(selectedFile)}
                          className="flex items-center gap-1.5 px-2.5 min-h-[44px] md:min-h-0 md:py-1 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs md:text-[11px] font-medium transition-colors ml-1"
                        >
                          <Sparkles size={12} />
                          Ask AI
                        </button>
                        <button
                          type="button"
                          onClick={() => setSelectedFile(null)}
                          aria-label="Close file preview"
                          className="md:hidden w-11 h-11 flex items-center justify-center rounded-lg text-zinc-500 hover:text-zinc-900 dark:hover:text-white"
                        >
                          <X size={16} />
                        </button>
                      </div>
                    </div>
                    <div className="flex-1 overflow-auto p-3">
                      {loadingFile ? (
                        <div className="p-2 text-xs text-zinc-400 font-mono flex items-center gap-2">
                          <Loader2 size={13} className="animate-spin" />
                          Loading file contents...
                        </div>
                      ) : previewLines.length > 0 ? (
                        <div className="text-xs font-mono leading-relaxed">
                          {previewLines.map((lineText, idx) => {
                            const lineNo = idx + 1;
                            const isTarget =
                              highlightLine !== null &&
                              lineNo >= highlightLine &&
                              lineNo <= (highlightEndLine ?? highlightLine);
                            return (
                              <div
                                key={lineNo}
                                id={`file-line-${lineNo}`}
                                onClick={() => {
                                  if (isTarget) {
                                    setHighlightLine(null);
                                    setHighlightEndLine(null);
                                  } else {
                                    setHighlightLine(lineNo);
                                    setHighlightEndLine(lineNo);
                                  }
                                }}
                                className={`flex gap-3 px-2 py-0.5 rounded cursor-pointer ${isTarget
                                  ? "bg-amber-500/15 text-zinc-900 dark:text-white"
                                  : "text-zinc-700 dark:text-zinc-300 hover:bg-zinc-900/[0.03] dark:hover:bg-white/[0.03]"
                                  }`}
                              >
                                <span className="w-9 text-right select-none text-zinc-400 dark:text-zinc-500 shrink-0 tabular-nums">
                                  {lineNo}
                                </span>
                                <span
                                  className={
                                    wrapLines
                                      ? "whitespace-pre-wrap break-words min-w-0"
                                      : "whitespace-pre"
                                  }
                                >
                                  {lineText || " "}
                                </span>
                              </div>
                            );
                          })}
                        </div>
                      ) : (
                        <div className="p-2 text-xs text-zinc-400 font-mono">(Empty file)</div>
                      )}
                    </div>
                  </>
                );
              })() : (
                <div className="flex-1 flex flex-col items-center justify-center text-center p-6 text-zinc-400">
                  <FolderTree size={28} className="mb-2 opacity-40" />
                  <p className="text-xs">Select a file from the tree to inspect its source</p>
                </div>
              )}
            </div>
          </div>
        ) : activeTab === "techdebt" ? (() => {
          const severityCounts = {
            all: totalDebtCount,
            critical: repo.techDebtItems.filter((i) => i.severity === "critical").length,
            warning: repo.techDebtItems.filter((i) => i.severity === "warning").length,
            info: repo.techDebtItems.filter((i) => i.severity === "info").length,
          };
          const checksRan =
            repo.source === "github"
              ? repo.techDebtChecks || []
              : repo.techDebtChecks || [
                "Secret-looking strings",
                "Broken relative imports",
                "Circular imports",
                "Unused dependencies",
                "Missing lockfile",
                "Oversized source files (>100 KB)",
                "TODO / FIXME & debug leftovers",
                "Missing automated tests",
                "tsconfig.json strict flag",
              ];

          return (
            <div className="h-full overflow-y-auto overscroll-contain p-4 md:p-6">
              <div className="max-w-3xl mx-auto space-y-5 min-w-0">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-zinc-900/[0.07] dark:border-white/[0.07]">
                  <div>
                    <h2 className="text-lg font-semibold text-zinc-900 dark:text-[#ececf1]">
                      Tech Debt
                    </h2>
                    <p className="text-xs text-zinc-500 dark:text-zinc-400">
                      {totalDebtCount} {totalDebtCount === 1 ? "finding" : "findings"} verified from repository files
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-1 p-1 rounded-xl bg-[#ededf0] dark:bg-[#141416] border border-zinc-900/[0.07] dark:border-white/[0.07] w-full sm:w-fit">
                    {(["all", "critical", "warning", "info"] as const).map((level) => (
                      <button
                        key={level}
                        type="button"
                        onClick={() => setDebtFilter(level)}
                        className={`inline-flex items-center justify-center gap-1.5 px-2.5 min-h-[44px] md:min-h-0 md:py-1 rounded-lg text-xs md:text-[11px] font-medium capitalize transition-colors ${debtFilter === level
                          ? "bg-[#fcfcfd] dark:bg-[#2a2a2e] text-zinc-900 dark:text-white shadow-sm"
                          : "text-zinc-600 dark:text-zinc-300 hover:text-zinc-900 dark:hover:text-white"
                          }`}
                      >
                        <span>{level}</span>
                        <span className="text-[10px] font-mono opacity-70">
                          {severityCounts[level]}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>

                {totalDebtCount > 0 ? (
                  filteredDebt.length > 0 ? (
                    <div className="space-y-3">
                      {filteredDebt.map((item) => {
                        const badgeColor =
                          item.severity === "critical"
                            ? "bg-red-500/10 text-red-600 dark:text-red-400 border-red-500/20"
                            : item.severity === "warning"
                              ? "bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/20"
                              : "bg-blue-500/10 text-blue-600 dark:text-blue-400 border-blue-500/20";

                        const affected =
                          item.affectedFiles && item.affectedFiles.length > 0
                            ? item.affectedFiles
                            : item.file
                              ? [{ path: item.file }]
                              : [];
                        const isExpanded = expandedDebtIds[item.id] ?? true;
                        const showAll = Boolean(showAllDebtFiles[item.id]);
                        const visibleFiles = showAll ? affected : affected.slice(0, 5);

                        return (
                          <div
                            key={item.id}
                            className={`p-4 rounded-2xl border bg-[#f5f5f7] dark:bg-[#17171a] border-zinc-900/[0.08] dark:border-white/[0.08] space-y-2.5 transition-opacity ${item.resolved ? "opacity-65" : ""
                              }`}
                          >
                            <div className="flex items-start justify-between gap-3">
                              <div className="min-w-0 space-y-1">
                                <div className="flex items-center gap-2 flex-wrap">
                                  <span
                                    className={`text-[10px] font-semibold uppercase px-2 py-0.5 rounded-full border ${badgeColor}`}
                                  >
                                    {item.severity}
                                  </span>
                                  <h4
                                    className={`text-sm font-semibold ${item.resolved
                                      ? "line-through text-zinc-400 dark:text-zinc-500"
                                      : "text-zinc-900 dark:text-[#ececf1]"
                                      }`}
                                  >
                                    {item.title}
                                  </h4>
                                </div>
                                <p className="text-xs text-zinc-600 dark:text-zinc-400 leading-relaxed">
                                  {item.description}
                                </p>
                              </div>

                              <button
                                type="button"
                                onClick={() => onToggleTechDebt(item.id)}
                                aria-label={item.resolved ? "Mark unresolved" : "Mark resolved"}
                                title={item.resolved ? "Mark unresolved" : "Mark resolved"}
                                className="inline-flex items-center justify-center gap-1 min-w-[44px] min-h-[44px] md:min-w-0 md:min-h-0 px-2 py-1 rounded-lg text-xs md:text-[11px] font-medium text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200/70 dark:hover:bg-white/[0.08] transition-colors shrink-0"
                              >
                                {item.resolved ? (
                                  <CheckCircle2 size={14} className="text-emerald-500" />
                                ) : (
                                  <Circle size={14} className="text-zinc-400" />
                                )}
                                <span className="hidden sm:inline">
                                  {item.resolved ? "Resolved" : "Resolve"}
                                </span>
                              </button>
                            </div>

                            {affected.length > 0 && (
                              <div className="pt-1.5 border-t border-zinc-900/[0.06] dark:border-white/[0.06]">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setExpandedDebtIds((prev) => ({
                                      ...prev,
                                      [item.id]: !isExpanded,
                                    }))
                                  }
                                  className="inline-flex items-center gap-1 text-[11px] font-medium text-zinc-500 dark:text-zinc-400 hover:text-zinc-800 dark:hover:text-zinc-200 transition-colors"
                                >
                                  {isExpanded ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
                                  <span>
                                    Affected files ({affected.length})
                                  </span>
                                </button>

                                {isExpanded && (
                                  <div className="mt-2 space-y-1">
                                    {visibleFiles.map((af, idx) => (
                                      <button
                                        key={`${af.path}-${af.line ?? idx}`}
                                        type="button"
                                        onClick={() => handleOpenFileInTab(af.path, af.line)}
                                        className="w-full text-left px-3 py-1.5 rounded-xl bg-[#fcfcfd] dark:bg-[#212124] border border-zinc-900/[0.07] dark:border-white/[0.07] hover:border-blue-500/40 flex items-center justify-between gap-2 text-xs transition-colors"
                                      >
                                        <div className="min-w-0 flex items-center gap-2">
                                          <FileCode size={12} className="text-zinc-400 shrink-0" />
                                          <span className="font-mono text-zinc-800 dark:text-zinc-200 truncate">
                                            {af.path}
                                          </span>
                                          {af.detail && (
                                            <span className="text-[11px] text-zinc-400 dark:text-zinc-500 truncate hidden sm:inline">
                                              {af.detail}
                                            </span>
                                          )}
                                        </div>
                                        <span className="text-[11px] font-mono text-blue-600 dark:text-blue-400 shrink-0">
                                          {typeof af.line === "number"
                                            ? `line ${af.line}`
                                            : typeof af.size === "number"
                                              ? `${(af.size / 1024).toFixed(1)} KB`
                                              : "open"}
                                        </span>
                                      </button>
                                    ))}

                                    {affected.length > 5 && (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setShowAllDebtFiles((prev) => ({
                                            ...prev,
                                            [item.id]: !showAll,
                                          }))
                                        }
                                        className="text-[11px] font-medium text-blue-600 dark:text-blue-400 hover:underline pt-1 pl-1"
                                      >
                                        {showAll
                                          ? "Show fewer"
                                          : `Show ${affected.length - 5} more`}
                                      </button>
                                    )}
                                  </div>
                                )}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="p-6 rounded-2xl bg-[#f5f5f7] dark:bg-[#17171a] border border-zinc-900/[0.08] dark:border-white/[0.08] flex items-center justify-between gap-3">
                      <span className="text-xs text-zinc-500 dark:text-zinc-400">
                        No {debtFilter} issues found.
                      </span>
                      <button
                        type="button"
                        onClick={() => setDebtFilter("all")}
                        className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline"
                      >
                        Show all
                      </button>
                    </div>
                  )
                ) : (
                  <div className="p-5 rounded-2xl bg-[#f5f5f7] dark:bg-[#17171a] border border-zinc-900/[0.08] dark:border-white/[0.08] space-y-3">
                    <div className="text-sm font-medium text-zinc-800 dark:text-zinc-200">
                      No issues found by the checks we run
                    </div>
                    {checksRan.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {checksRan.map((check) => (
                          <span
                            key={check}
                            className="px-2.5 py-1 rounded-lg bg-[#fcfcfd] dark:bg-[#212124] border border-zinc-900/[0.07] dark:border-white/[0.07] text-[11px] text-zinc-500 dark:text-zinc-400"
                          >
                            {check}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          );
        })() : activeTab === "readme" ? (
          <div className="h-full overflow-y-auto overscroll-contain p-3 md:p-6">
            <div className="rounded-2xl bg-[#fcfcfd] dark:bg-[#17171a] border border-zinc-900/[0.08] dark:border-white/[0.08] overflow-hidden shadow-sm min-w-0">
              <div className="px-4 py-2.5 border-b border-zinc-900/[0.07] dark:border-white/[0.07] bg-[#f5f5f7] dark:bg-[#212124]/90 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="flex items-center gap-1.5 text-xs font-mono font-semibold text-zinc-900 dark:text-[#ececf1]">
                    <BookOpen size={13} className="text-zinc-500 dark:text-zinc-400 shrink-0" />
                    <span>README.md</span>
                  </div>
                  <span
                    className={`text-[10px] px-1.5 py-0.5 rounded-md font-medium ${repo.hasReadme && !isGeneratedReadme
                      ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
                      : "bg-zinc-900/[0.06] dark:bg-white/[0.07] text-zinc-500 dark:text-zinc-400"
                      }`}
                  >
                    {repo.hasReadme && !isGeneratedReadme ? "Repository README" : "Auto-generated"}
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  <div className="flex items-center gap-0.5 p-0.5 rounded-lg bg-[#fcfcfd] dark:bg-[#141416] border border-zinc-900/[0.07] dark:border-white/[0.07]">
                    <button
                      type="button"
                      onClick={() => setViewMode("rendered")}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium transition-colors ${viewMode === "rendered"
                        ? "bg-[#ededf0] dark:bg-[#2a2a2e] text-zinc-900 dark:text-white"
                        : "text-zinc-500 dark:text-zinc-400 hover:text-zinc-800 dark:hover:text-zinc-200"
                        }`}
                    >
                      <Eye size={13} />
                      Preview
                    </button>
                    <button
                      type="button"
                      onClick={() => setViewMode("raw")}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium transition-colors ${viewMode === "raw"
                        ? "bg-[#ededf0] dark:bg-[#2a2a2e] text-zinc-900 dark:text-white"
                        : "text-zinc-500 dark:text-zinc-400 hover:text-zinc-800 dark:hover:text-zinc-200"
                        }`}
                    >
                      <Code2 size={13} />
                      Code
                    </button>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={handleCopy}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium bg-[#fcfcfd] dark:bg-[#2a2a2e] border border-zinc-900/[0.08] dark:border-white/[0.08] text-zinc-700 dark:text-zinc-200 hover:border-blue-500/40 transition-colors"
                    >
                      {copied ? <Check size={13} className="text-emerald-500" /> : <Copy size={13} />}
                      <span>{copied ? "Copied" : "Copy"}</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleDownload}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium bg-blue-600 hover:bg-blue-500 text-white transition-colors"
                    >
                      <Download size={13} />
                      <span>Download</span>
                    </button>
                  </div>
                </div>
              </div>

              <div className={viewMode === "raw" ? "p-4 md:p-5 overflow-x-auto" : "p-4 md:p-8 min-w-0"}>
                {viewMode === "raw" ? (
                  <pre className="text-xs font-mono text-zinc-700 dark:text-zinc-300 whitespace-pre-wrap break-words leading-relaxed">
                    {currentMarkdown}
                  </pre>
                ) : (
                  <MarkdownRenderer
                    content={currentMarkdown}
                    repoBaseUrl={
                      repo.source === "github" && repo.fullName && repo.defaultBranch
                        ? `https://raw.githubusercontent.com/${repo.fullName}/${repo.defaultBranch}`
                        : undefined
                    }
                    repoWebBaseUrl={
                      repo.source === "github" && repo.fullName && repo.defaultBranch
                        ? `https://github.com/${repo.fullName}/blob/${repo.defaultBranch}`
                        : undefined
                    }
                  />
                )}
              </div>
            </div>
          </div>
        ) : activeTab === "summarize" ? (
          <div className="h-full overflow-y-auto overscroll-contain p-4 md:p-6 space-y-5">
            {/* 1. HEADER */}
            <div className="space-y-2 pb-4 border-b border-zinc-900/[0.07] dark:border-white/[0.07]">
              <h2 className="text-lg font-semibold text-zinc-900 dark:text-[#ececf1]">
                {repo.fullName}
              </h2>
              <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-500 dark:text-zinc-400">
                {repo.defaultBranch && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#f5f5f7] dark:bg-[#17171a] border border-zinc-900/[0.07] dark:border-white/[0.07] font-mono">
                    <GitBranch size={12} className="text-blue-500" />
                    {repo.defaultBranch}
                  </span>
                )}
                {repo.commitShortSha && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#f5f5f7] dark:bg-[#17171a] border border-zinc-900/[0.07] dark:border-white/[0.07] font-mono">
                    <GitCommit size={12} className="text-zinc-400" />
                    {repo.commitShortSha}
                  </span>
                )}
                {typeof repo.stars === "number" && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#f5f5f7] dark:bg-[#17171a] border border-zinc-900/[0.07] dark:border-white/[0.07]">
                    <Star size={12} className="text-amber-500 fill-amber-500" />
                    {repo.stars.toLocaleString()}
                  </span>
                )}
              </div>
            </div>

            {/* 2. SUMMARY / WHAT IT IS */}
            <div className="p-4 rounded-2xl bg-[#f5f5f7] dark:bg-[#17171a] border border-zinc-900/[0.08] dark:border-white/[0.08] space-y-3">
              {!(insights?.summary && insights.summary.length > 0) && (
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                    What it is
                  </span>
                </div>
              )}

              {loadingInsights || loadingLocalSummary ? (
                <div className="flex items-center gap-2 text-xs text-zinc-500 dark:text-zinc-400 py-1">
                  <Loader2 size={13} className="animate-spin text-blue-500" />
                  <span>Writing the summary</span>
                </div>
              ) : repo.source === "local" && (localSummaryError || insightsError) ? (
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs text-zinc-600 dark:text-zinc-300 break-words">
                    {localSummaryError?.message || insightsError}
                  </p>
                  {(localSummaryError?.code === "bad_user_key" || insightsErrorCode === "bad_user_key") &&
                  onOpenSettings ? (
                    <button
                      type="button"
                      onClick={onOpenSettings}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium bg-blue-600 hover:bg-blue-500 text-white transition-colors"
                    >
                      Open Settings
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void runLocalSummary()}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium bg-blue-600 hover:bg-blue-500 text-white transition-colors"
                    >
                      Retry
                    </button>
                  )}
                </div>
              ) : insightsError ? (
                <div className="space-y-2">
                  <p className="text-xs text-zinc-500 dark:text-zinc-400 break-words">
                    {insightsErrorCode === "bad_user_key"
                      ? insightsError
                      : insightsError || "AI overview unavailable"}
                  </p>
                  {insightsErrorCode === "bad_user_key" && onOpenSettings && (
                    <button
                      type="button"
                      onClick={onOpenSettings}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium bg-blue-600 hover:bg-blue-500 text-white transition-colors"
                    >
                      Open Settings
                    </button>
                  )}
                </div>
              ) : insights?.summary && insights.summary.length > 0 ? (
                <div className="space-y-4">
                  {insights.summary.map((section, sIdx) => (
                    <div key={`${section.title}-${sIdx}`} className="space-y-1.5">
                      <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                        {section.title}
                      </h3>
                      {section.bullets ? (
                        <ul className="list-disc pl-5 space-y-1.5 text-[15px] leading-[1.5] md:text-sm md:leading-relaxed text-zinc-800 dark:text-[#ececf1] break-words [overflow-wrap:anywhere]">
                          {section.items.map((item, iIdx) => (
                            <li key={iIdx}>{renderInlineCode(item)}</li>
                          ))}
                        </ul>
                      ) : (
                        <div className="space-y-2 text-[15px] leading-[1.5] md:text-sm md:leading-relaxed text-zinc-800 dark:text-[#ececf1] break-words [overflow-wrap:anywhere]">
                          {section.items.map((item, iIdx) => (
                            <p key={iIdx}>{renderInlineCode(item)}</p>
                          ))}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              ) : insights && insights.claims.length > 0 ? (
                <div className="space-y-2 text-[15px] leading-[1.5] md:text-sm md:leading-relaxed text-zinc-800 dark:text-[#ececf1] break-words [overflow-wrap:anywhere]">
                  {insights.claims.map((claim, idx) => (
                    <p key={idx} title={`Source: ${claim.evidence}`}>
                      {renderInlineCode(claim.text)}
                    </p>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-zinc-500 dark:text-zinc-400">
                  {repo.hasReadme
                    ? "Summary could not be verified against the repository files."
                    : "No README found. Inspect the manifest or source files below."}
                </p>
              )}

              {repo.analysis?.notes && repo.analysis.notes.length > 0 && (
                <div className="pt-2 border-t border-zinc-900/[0.06] dark:border-white/[0.06] space-y-1">
                  {repo.analysis.notes.map((note, idx) => (
                    <p key={idx} className="text-[11px] text-zinc-500 dark:text-zinc-400">
                      {note}
                    </p>
                  ))}
                </div>
              )}
            </div>

            {/* 3. NUMBERS (Computed tiles; Issues tile hidden if 0) */}
            <div
              className={`grid gap-3 ${repo.techDebtItems.length > 0 ? "grid-cols-2 sm:grid-cols-4" : "grid-cols-3"
                }`}
            >
              <div className="p-3.5 rounded-xl bg-[#f5f5f7] dark:bg-[#17171a] border border-zinc-900/[0.07] dark:border-white/[0.07]">
                <div className="text-[11px] text-zinc-500 dark:text-zinc-400">Files</div>
                <div className="text-base font-semibold text-zinc-900 dark:text-[#ececf1] mt-0.5">
                  {repo.totalFiles.toLocaleString()}
                </div>
                {(repo.treeTruncated || repo.totalFiles > repo.files.length) && (
                  <div className="text-[10px] text-amber-600 dark:text-amber-400 mt-0.5">
                    {repo.files.length} in file tree{repo.treeTruncated ? " (truncated)" : ""}
                  </div>
                )}
              </div>

              <div className="p-3.5 rounded-xl bg-[#f5f5f7] dark:bg-[#17171a] border border-zinc-900/[0.07] dark:border-white/[0.07]">
                <div className="text-[11px] text-zinc-500 dark:text-zinc-400">Main language</div>
                <div className="text-base font-semibold text-zinc-900 dark:text-[#ececf1] mt-0.5 truncate">
                  {mainLanguage}
                </div>
              </div>

              <button
                type="button"
                onClick={() => onTabChange("setup")}
                className="text-left p-3.5 rounded-xl bg-[#f5f5f7] dark:bg-[#17171a] border border-zinc-900/[0.07] dark:border-white/[0.07] hover:border-blue-500/40 transition-colors"
              >
                <div className="text-[11px] text-zinc-500 dark:text-zinc-400">Dependencies</div>
                <div className="text-base font-semibold text-blue-600 dark:text-blue-400 mt-0.5">
                  {dependencies.length}
                </div>
              </button>

              {repo.techDebtItems.length > 0 && (
                <button
                  type="button"
                  onClick={() => onTabChange("techdebt")}
                  className="text-left p-3.5 rounded-xl bg-[#f5f5f7] dark:bg-[#17171a] border border-zinc-900/[0.07] dark:border-white/[0.07] hover:border-blue-500/40 transition-colors"
                >
                  <div className="text-[11px] text-zinc-500 dark:text-zinc-400">Tech Debt</div>
                  <div className="text-base font-semibold text-blue-600 dark:text-blue-400 mt-0.5">
                    {repo.techDebtItems.length}
                  </div>
                </button>
              )}
            </div>

            {/* 4. LANGUAGE BAR (Flat colors, sums to 100%) */}
            {languageBreakdown.length > 0 && (
              <div className="p-4 rounded-2xl bg-[#f5f5f7] dark:bg-[#17171a] border border-zinc-900/[0.07] dark:border-white/[0.07] space-y-3">
                <div className="text-xs font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                  Languages
                </div>
                <div className="h-2 w-full rounded-full overflow-hidden flex bg-[#ededf0] dark:bg-[#2a2a2e]">
                  {languageBreakdown.map((item, idx) => (
                    <div
                      key={item.language}
                      style={{ width: `${item.share}%` }}
                      className={`${LANG_FLAT_COLORS[idx % LANG_FLAT_COLORS.length]} h-full`}
                      title={`${item.language}: ${item.share}%`}
                    />
                  ))}
                </div>
                <div className="flex flex-wrap gap-x-4 gap-y-1.5">
                  {languageBreakdown.map((item, idx) => (
                    <div
                      key={item.language}
                      className="inline-flex items-center gap-1.5 text-xs text-zinc-700 dark:text-zinc-300"
                    >
                      <span
                        className={`w-2.5 h-2.5 rounded-full ${LANG_FLAT_COLORS[idx % LANG_FLAT_COLORS.length]}`}
                      />
                      <span className="font-medium">{item.language}</span>
                      <span className="text-zinc-400 font-mono text-[11px]">{item.share}%</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* 5. REPOSITORY STRUCTURE */}
            {topFolders.length > 0 && (
              <div className="space-y-2.5">
                <div className="text-xs font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                  Repository structure
                </div>
                <div className="rounded-2xl bg-[#f5f5f7] dark:bg-[#17171a] border border-zinc-900/[0.07] dark:border-white/[0.07] divide-y divide-zinc-900/[0.06] dark:divide-white/[0.06]">
                  {topFolders.map((folder) => {
                    const aiDesc = insights?.folderDescriptions?.[folder.name];
                    return (
                      <div
                        key={folder.name}
                        className="px-4 py-2.5 flex items-center justify-between gap-3"
                      >
                        <div className="min-w-0 flex items-center gap-2.5">
                          <Folder size={14} className="text-blue-500 shrink-0" />
                          <span className="text-xs font-mono font-semibold text-zinc-900 dark:text-[#ececf1] shrink-0">
                            {folder.name}
                          </span>
                          {aiDesc && (
                            <span className="text-xs text-zinc-500 dark:text-zinc-400 truncate">
                              {aiDesc}
                            </span>
                          )}
                        </div>
                        <span className="text-[11px] font-mono text-zinc-500 dark:text-zinc-400 shrink-0">
                          {folder.fileCount.toLocaleString()} files
                        </span>
                      </div>
                    );
                  })}
                  {repo.extraFolderCount > 0 && (
                    <div className="px-4 py-2 text-[11px] text-zinc-500 dark:text-zinc-400">
                      and {repo.extraFolderCount} more folders
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* 6. START HERE */}
            {startHere.length > 0 && (
              <div className="space-y-2.5">
                <div className="text-xs font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                  Start here
                </div>
                <div className="space-y-2">
                  {startHere.map((item) => (
                    <button
                      key={item.path}
                      type="button"
                      onClick={() => handleOpenFileInTab(item.path)}
                      className="w-full text-left p-3 rounded-xl bg-[#f5f5f7] dark:bg-[#17171a] border border-zinc-900/[0.07] dark:border-white/[0.07] hover:border-blue-500/40 transition-colors flex items-center justify-between gap-3 group"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-mono font-semibold text-blue-600 dark:text-blue-400 truncate">
                          {item.path}
                        </div>
                        <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                          {item.reason}
                        </p>
                      </div>
                      <ArrowRight
                        size={14}
                        className="text-zinc-400 group-hover:text-blue-500 shrink-0 transition-colors"
                      />
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* 7. MAIN PACKAGES */}
            {mainPackages.length > 0 && (
              <div className="space-y-2.5">
                <div className="text-xs font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                  Main packages
                </div>
                <div className="flex flex-wrap gap-2">
                  {mainPackages.map((pkg) => {
                    const isSelected = selectedPackage === pkg.name;
                    return (
                      <button
                        key={pkg.name}
                        type="button"
                        onClick={() => setSelectedPackage(isSelected ? null : pkg.name)}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-mono border transition-colors ${isSelected
                          ? "bg-blue-600 text-white border-blue-600"
                          : "bg-[#f5f5f7] dark:bg-[#17171a] border-zinc-900/[0.08] dark:border-white/[0.08] text-zinc-800 dark:text-zinc-200 hover:border-blue-500/40"
                          }`}
                      >
                        <Package size={12} />
                        <span>{pkg.name}</span>
                        {pkg.importCount > 0 && (
                          <span
                            className={`text-[10px] ${isSelected ? "text-blue-100" : "text-zinc-400"
                              }`}
                          >
                            ({pkg.importCount})
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>

                {activePackageObj && (
                  <div className="p-3.5 rounded-xl bg-[#f5f5f7] dark:bg-[#17171a] border border-zinc-900/[0.08] dark:border-white/[0.08] space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-mono font-semibold text-zinc-900 dark:text-[#ececf1]">
                        {activePackageObj.name}
                      </span>
                      <span className="text-[11px] text-zinc-500 dark:text-zinc-400">
                        Declared in {activePackageObj.manifest}
                      </span>
                    </div>
                    {activePackageObj.usedIn.length > 0 ? (
                      <div className="flex flex-wrap gap-1.5">
                        {activePackageObj.usedIn.map((filePath) => (
                          <button
                            key={filePath}
                            type="button"
                            onClick={() => handleOpenFileInTab(filePath)}
                            className="px-2 py-0.5 rounded bg-[#fcfcfd] dark:bg-[#212124] border border-zinc-900/[0.07] dark:border-white/[0.07] text-[11px] font-mono text-blue-600 dark:text-blue-400 hover:underline"
                          >
                            {filePath}
                          </button>
                        ))}
                      </div>
                    ) : (
                      <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                        No imports detected in the scanned entry files.
                      </p>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        ) : activeTab === "setup" ? (() => {
          const scripts = repo.packageJson?.scripts
            ? (repo.packageJson.scripts as Record<string, string>)
            : {};
          const hasPkgJson = repo.files.some((f) => f.path.toLowerCase() === "package.json");
          const hasPnpmLock = repo.files.some((f) => f.path.toLowerCase() === "pnpm-lock.yaml");
          const hasYarnLock = repo.files.some((f) => f.path.toLowerCase() === "yarn.lock");
          const hasRequirements = repo.files.some((f) => f.path.toLowerCase() === "requirements.txt");
          const hasPyproject = repo.files.some((f) => f.path.toLowerCase() === "pyproject.toml");
          const hasGoMod = repo.files.some((f) => f.path.toLowerCase() === "go.mod");
          const hasPom = repo.files.some((f) => f.path.toLowerCase() === "pom.xml");
          const hasIndexHtml = repo.files.some((f) => f.path.toLowerCase() === "index.html");
          const pmRunPrefix = hasPnpmLock ? "pnpm" : hasYarnLock ? "yarn" : "npm run";

          const info = repo.setupInfo;
          const isStaticSite =
            info?.isStaticSite ??
            (!hasPkgJson &&
              !hasRequirements &&
              !hasPyproject &&
              !hasGoMod &&
              !hasPom &&
              hasIndexHtml &&
              ["HTML", "CSS", "JavaScript", "Unknown"].includes(repo.mainLanguage));

          const runtimes = info?.runtimes ?? [];
          const installCommands = info?.installCommands ?? [];
          const envTemplateFile = info?.envTemplateFile;
          const envVarDetails = info?.envVarDetails ?? [];
          const otherNeeds = info?.otherNeeds ?? [];
          const runCommand =
            info?.runCommand ??
            (scripts.dev
              ? `${pmRunPrefix} dev`
              : scripts.start
                ? hasPnpmLock
                  ? "pnpm start"
                  : hasYarnLock
                    ? "yarn start"
                    : "npm start"
                : undefined);
          const runSource =
            info?.runSource ??
            (scripts.dev
              ? "from package.json scripts.dev"
              : scripts.start
                ? "from package.json scripts.start"
                : undefined);
          const runVerified = info?.runVerified ?? Boolean(scripts.dev || scripts.start);
          const runPortUrl = info?.runPortUrl;
          const runPortSource = info?.runPortSource;
          const testCommand =
            info?.testCommand ??
            (typeof scripts.test === "string" &&
              scripts.test.trim() &&
              !scripts.test.includes("no test specified")
              ? hasPnpmLock
                ? "pnpm test"
                : hasYarnLock
                  ? "yarn test"
                  : "npm test"
              : undefined);
          const testSource =
            info?.testSource ?? (testCommand ? "from package.json scripts.test" : undefined);
          const testVerified = info?.testVerified ?? Boolean(testCommand);
          const commonProblems = info?.commonProblems ?? [];

          const copyCommand = (cmd: string) => {
            navigator.clipboard.writeText(cmd);
            toast.success("Copied command");
          };

          const renderCmdBox = (cmd: string, label = "bash") => (
            <div className="rounded-xl overflow-hidden border border-zinc-900/[0.08] dark:border-white/[0.08] bg-[#141416] text-[#ececf1] min-w-0">
              <div className="flex items-center justify-between gap-2 px-3.5 py-1.5 bg-[#1c1c1f] border-b border-white/[0.07] text-xs md:text-[11px] font-mono text-zinc-400">
                <span className="truncate">{label}</span>
                <button
                  type="button"
                  onClick={() => copyCommand(cmd)}
                  className="inline-flex items-center gap-1 px-2.5 min-h-[44px] md:min-h-0 md:px-2 md:py-0.5 rounded hover:bg-white/[0.08] text-zinc-200 hover:text-white transition-colors shrink-0"
                >
                  <Copy size={12} />
                  Copy
                </button>
              </div>
              <pre className="p-3.5 text-xs font-mono leading-relaxed overflow-x-auto">
                {cmd}
              </pre>
            </div>
          );

          interface SetupStep {
            id: string;
            title: string;
            source: string;
            verified: boolean;
            description?: string;
            command?: string;
            windowsCommand?: string;
            macCommand?: string;
            commandLabel?: string;
            expectedResult: string;
            extra?: React.ReactNode;
          }

          const steps: SetupStep[] = [];
          const zipUrl =
            repo.source === "github"
              ? `https://github.com/${repo.fullName}/archive/refs/heads/${repo.defaultBranch || "main"}.zip`
              : null;

          if (isStaticSite) {
            steps.push({
              id: "get-code",
              title: "Get the code",
              source: repo.source === "github" ? "from GitHub repository" : "from local folder",
              verified: true,
              description:
                repo.source === "github"
                  ? "Clone the repository with Git, or download and extract the ZIP archive."
                  : "Open the project folder in your terminal.",
              command:
                repo.source === "github"
                  ? `git clone https://github.com/${repo.fullName}.git\ncd ${repo.name}`
                  : `cd ${repo.name}`,
              expectedResult: `Your terminal is inside the ${repo.name} folder and index.html is visible.`,
              extra: zipUrl ? (
                <div className="text-xs text-zinc-500 dark:text-zinc-400">
                  Alternative without Git:{" "}
                  <a
                    href={zipUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-blue-600 dark:text-blue-400 hover:underline font-medium"
                  >
                    Download ZIP
                  </a>
                  , unzip it, and open the extracted folder.
                </div>
              ) : null,
            });

            steps.push({
              id: "run-static",
              title: "Open index.html or run a local server",
              source: "from index.html",
              verified: true,
              description:
                "Double-click index.html to open it directly in your browser, or serve it locally:",
              windowsCommand: "python -m http.server 8000",
              macCommand: "python3 -m http.server 8000",
              expectedResult:
                "Serving HTTP on port 8000 appears; open http://localhost:8000 in your browser.",
            });
          } else {
            if (repo.source === "github" || runtimes.length > 0) {
              const checkCmds: string[] = [];
              if (repo.source === "github") checkCmds.push("git --version");
              runtimes.forEach((rt) => {
                if (rt.checkCommand) checkCmds.push(rt.checkCommand);
              });
              steps.push({
                id: "prerequisites",
                title: "Install prerequisites",
                source:
                  runtimes.length > 0
                    ? runtimes.map((r) => r.source).join(", ")
                    : "from repository source",
                verified: runtimes.every((r) => r.verified),
                description:
                  "Install Git and the required runtime(s), then verify they are available in your terminal.",
                command: checkCmds.join("\n"),
                expectedResult:
                  "Each command prints a version number without a 'command not found' error.",
                extra: (
                  <div className="flex flex-wrap gap-2">
                    {repo.source === "github" && (
                      <a
                        href="https://git-scm.com/downloads"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#fcfcfd] dark:bg-[#212124] border border-zinc-900/[0.08] dark:border-white/[0.08] text-xs text-zinc-700 dark:text-zinc-200 hover:border-blue-500/40"
                      >
                        <span className="font-semibold">Git</span>
                        <span className="text-blue-600 dark:text-blue-400">Download</span>
                      </a>
                    )}
                    {runtimes.map((rt) => (
                      <div
                        key={`${rt.name}-${rt.source}`}
                        className="inline-flex flex-wrap items-center gap-1.5 px-2.5 py-1 max-w-full rounded-lg bg-[#fcfcfd] dark:bg-[#212124] border border-zinc-900/[0.08] dark:border-white/[0.08] text-xs"
                      >
                        <span className="font-semibold text-zinc-900 dark:text-[#ececf1]">
                          {rt.name}
                        </span>
                        <span className="font-mono text-zinc-600 dark:text-zinc-300">
                          {rt.version || "version not pinned"}
                        </span>
                        {rt.packageManager && (
                          <span className="text-[11px] text-zinc-400">
                            ({rt.packageManager})
                          </span>
                        )}
                        {rt.downloadUrl && (
                          <a
                            href={rt.downloadUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-blue-600 dark:text-blue-400 hover:underline ml-1"
                          >
                            Download
                          </a>
                        )}
                      </div>
                    ))}
                  </div>
                ),
              });
            }

            steps.push({
              id: "get-code",
              title: "Get the code",
              source: repo.source === "github" ? "from GitHub repository" : "from local folder",
              verified: true,
              description:
                repo.source === "github"
                  ? "Clone the repository and move into the project folder."
                  : "Open a terminal inside the project root folder.",
              command:
                repo.source === "github"
                  ? `git clone https://github.com/${repo.fullName}.git\ncd ${repo.name}`
                  : `cd ${repo.name}`,
              expectedResult: `Your terminal prompt is now inside the ${repo.name} directory.`,
              extra: zipUrl ? (
                <div className="text-xs text-zinc-500 dark:text-zinc-400">
                  Alternative without Git:{" "}
                  <a
                    href={zipUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-blue-600 dark:text-blue-400 hover:underline font-medium"
                  >
                    Download ZIP
                  </a>
                  , extract the archive, and open the extracted folder in your terminal.
                </div>
              ) : null,
            });

            if (repo.source === "github" && repo.commitShortSha) {
              steps.push({
                id: "checkout-commit",
                title: "Checkout the analysed commit (optional)",
                source: `from Git commit ${repo.commitShortSha}`,
                verified: true,
                description:
                  "Run this if you want your local files to match the exact commit analysed here.",
                command: `git checkout ${repo.commitShortSha}`,
                expectedResult: `Git reports HEAD is now at ${repo.commitShortSha}.`,
              });
            }

            if (hasRequirements || hasPyproject || repo.mainLanguage === "Python") {
              steps.push({
                id: "create-env",
                title: "Create and activate virtual environment",
                source: hasRequirements
                  ? "from requirements.txt"
                  : hasPyproject
                    ? "from pyproject.toml"
                    : "from Python project",
                verified: hasRequirements || hasPyproject,
                description:
                  "Isolate Python packages in a local .venv folder before installing dependencies.",
                windowsCommand: "python -m venv .venv\n.venv\\Scripts\\activate",
                macCommand: "python3 -m venv .venv\nsource .venv/bin/activate",
                expectedResult: "Your terminal prompt starts with (.venv).",
              });
            }

            if (installCommands.length > 0) {
              steps.push({
                id: "install-deps",
                title: "Install dependencies",
                source: info?.installSource || "from repository manifest",
                verified: info?.installVerified ?? true,
                description: "Install the packages required by the project manifest.",
                command: installCommands.join("\n"),
                expectedResult: "Installation finishes with exit code 0 and no missing package errors.",
              });
            }

            if (envTemplateFile || envVarDetails.length > 0) {
              const envExampleContent = envVarDetails.map((e) => `${e.name}=`).join("\n");
              steps.push({
                id: "configure-env",
                title: "Configure environment variables",
                source: envTemplateFile
                  ? `from ${envTemplateFile}`
                  : "from source code env reads",
                verified: true,
                description: envTemplateFile
                  ? `Copy ${envTemplateFile} to .env and fill in your local values (never commit .env).`
                  : "Create a .env file in the project root with the variables the code reads.",
                windowsCommand: envTemplateFile ? `copy ${envTemplateFile} .env` : undefined,
                macCommand: envTemplateFile ? `cp ${envTemplateFile} .env` : undefined,
                command: !envTemplateFile && envExampleContent ? envExampleContent : undefined,
                commandLabel: !envTemplateFile ? ".env" : "bash",
                expectedResult: "A .env file exists in the project root with required keys set.",
                extra: (
                  <div className="space-y-2.5">
                    {envTemplateFile && envExampleContent && renderCmdBox(envExampleContent, ".env")}
                    {envVarDetails.length > 0 && (
                      <div className="rounded-xl overflow-hidden border border-zinc-900/[0.07] dark:border-white/[0.07] bg-[#fcfcfd] dark:bg-[#212124] divide-y divide-zinc-900/[0.06] dark:divide-white/[0.06]">
                        {envVarDetails.map((ev) => (
                          <div
                            key={ev.name}
                            className="px-3 py-2 flex items-center justify-between gap-3 text-xs"
                          >
                            <code className="font-mono font-semibold text-zinc-900 dark:text-[#ececf1] shrink-0">
                              {ev.name}
                            </code>
                            <span className="text-zinc-500 dark:text-zinc-400 truncate text-right">
                              {ev.meaning}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ),
              });
            }

            otherNeeds.forEach((need, idx) => {
              steps.push({
                id: `other-${need.kind}-${idx}`,
                title: need.title,
                source: need.source,
                verified: need.verified,
                description: need.description,
                command: need.command,
                windowsCommand: need.windowsCommand,
                macCommand: need.macCommand,
                expectedResult: need.expectedResult,
              });
            });

            steps.push({
              id: "run-project",
              title: "Run the project",
              source: runSource || "from repository manifests",
              verified: runVerified,
              description: runCommand
                ? runPortUrl
                  ? `Start the project and open ${runPortUrl} (${runPortSource}).`
                  : "Start the project in your terminal."
                : "Not found in this repo (no start/dev script or main entry point was detected).",
              command: runCommand,
              expectedResult: runPortUrl
                ? `Server starts without errors and ${runPortUrl} loads in your browser.`
                : runCommand
                  ? "The process starts cleanly with no crash or missing module errors."
                  : "Inspect the Files or README tab for custom launch instructions.",
            });

            if (testCommand) {
              steps.push({
                id: "run-tests",
                title: "Run the tests",
                source: testSource || "from repository test config",
                verified: testVerified,
                description: "Verify your setup by running the test suite.",
                command: testCommand,
                expectedResult: "All tests pass and the command exits with code 0.",
              });
            }

            if (commonProblems.length > 0) {
              steps.push({
                id: "common-problems",
                title: "Common problems",
                source: "from README.md",
                verified: true,
                description: "Issues noted in the repository's own README:",
                expectedResult: "Follow the README guidance above if you hit any of these errors.",
                extra: (
                  <div className="space-y-1.5">
                    {commonProblems.map((cp, idx) => (
                      <div
                        key={idx}
                        className="p-2.5 rounded-xl bg-[#fcfcfd] dark:bg-[#212124] border border-zinc-900/[0.07] dark:border-white/[0.07] text-xs space-y-0.5"
                      >
                        <div className="font-medium text-zinc-800 dark:text-zinc-200">
                          {cp.issue}
                        </div>
                        <div className="text-[11px] font-mono text-zinc-400">{cp.source}</div>
                      </div>
                    ))}
                  </div>
                ),
              });
            }
          }

          const completedCount = steps.filter(
            (s) => checkedSetupSteps[`${repo.id}:${s.id}`]
          ).length;

          return (
            <div className="h-full overflow-y-auto overscroll-contain p-4 md:p-6">
              <div className="max-w-3xl mx-auto space-y-6 min-w-0">
                <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-zinc-900/[0.07] dark:border-white/[0.07]">
                  <div className="space-y-1">
                    <h2 className="text-lg font-semibold text-zinc-900 dark:text-[#ececf1]">
                      Setup Guide
                    </h2>
                    <p className="text-xs text-zinc-500 dark:text-zinc-400">
                      Step-by-step instructions from zero to running {repo.name}.
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="px-2.5 py-1 rounded-lg bg-[#f5f5f7] dark:bg-[#17171a] border border-zinc-900/[0.07] dark:border-white/[0.07] text-xs font-mono text-zinc-600 dark:text-zinc-300">
                      {completedCount} / {steps.length} done
                    </span>
                  </div>
                </div>

                <div className="space-y-4">
                  {steps.map((step, idx) => {
                    const stepKey = `${repo.id}:${step.id}`;
                    const isChecked = Boolean(checkedSetupSteps[stepKey]);
                    const hasOsDiff = Boolean(step.windowsCommand && step.macCommand);
                    const activeCmd = hasOsDiff
                      ? setupOs === "windows"
                        ? step.windowsCommand
                        : step.macCommand
                      : step.command;

                    return (
                      <div
                        key={step.id}
                        className={`p-4 rounded-2xl border transition-colors space-y-3 min-w-0 ${isChecked
                          ? "bg-[#f5f5f7]/50 dark:bg-[#17171a]/60 border-emerald-500/25"
                          : "bg-[#f5f5f7] dark:bg-[#17171a] border-zinc-900/[0.08] dark:border-white/[0.08]"
                          }`}
                      >
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <label className="flex items-center gap-2.5 cursor-pointer select-none">
                            <input
                              type="checkbox"
                              checked={isChecked}
                              onChange={() =>
                                setCheckedSetupSteps((prev) => ({
                                  ...prev,
                                  [stepKey]: !prev[stepKey],
                                }))
                              }
                              className="w-4 h-4 rounded border-zinc-300 dark:border-zinc-600 accent-blue-600 cursor-pointer"
                            />
                            <span className="text-xs font-mono font-semibold text-blue-600 dark:text-blue-400">
                              {idx + 1}.
                            </span>
                            <span
                              className={`text-sm font-semibold ${isChecked
                                ? "line-through text-zinc-400 dark:text-zinc-500"
                                : "text-zinc-900 dark:text-[#ececf1]"
                                }`}
                            >
                              {step.title}
                            </span>
                          </label>

                          <div className="flex items-center gap-1.5">
                            <span className="text-[10px] font-mono px-2 py-0.5 rounded-md bg-[#fcfcfd] dark:bg-[#212124] border border-zinc-900/[0.07] dark:border-white/[0.07] text-zinc-500 dark:text-zinc-400">
                              {step.source}
                            </span>
                            <span
                              className={`text-[10px] font-medium px-1.5 py-0.5 rounded-md ${step.verified
                                ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
                                : "bg-amber-500/10 text-amber-700 dark:text-amber-400"
                                }`}
                            >
                              {step.verified ? "Verified" : "Not verified"}
                            </span>
                          </div>
                        </div>

                        {step.description && (
                          <p className="text-sm md:text-xs text-zinc-600 dark:text-zinc-300 pl-0 md:pl-7 leading-relaxed break-words">
                            {step.description}
                          </p>
                        )}

                        {step.extra && <div className="pl-0 md:pl-7 min-w-0">{step.extra}</div>}

                        {hasOsDiff && (
                          <div className="pl-0 md:pl-7 flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => setSetupOs("windows")}
                              className={`px-3 min-h-[44px] md:min-h-0 md:px-2.5 md:py-1 rounded-md text-xs md:text-[11px] font-medium transition-colors ${setupOs === "windows"
                                ? "bg-zinc-900 text-white dark:bg-[#ececf1] dark:text-zinc-900"
                                : "bg-[#fcfcfd] dark:bg-[#212124] text-zinc-600 dark:text-zinc-300 border border-zinc-900/[0.07] dark:border-white/[0.07]"
                                }`}
                            >
                              Windows
                            </button>
                            <button
                              type="button"
                              onClick={() => setSetupOs("mac")}
                              className={`px-3 min-h-[44px] md:min-h-0 md:px-2.5 md:py-1 rounded-md text-xs md:text-[11px] font-medium transition-colors ${setupOs === "mac"
                                ? "bg-zinc-900 text-white dark:bg-[#ececf1] dark:text-zinc-900"
                                : "bg-[#fcfcfd] dark:bg-[#212124] text-zinc-600 dark:text-zinc-300 border border-zinc-900/[0.07] dark:border-white/[0.07]"
                                }`}
                            >
                              Mac / Linux
                            </button>
                          </div>
                        )}

                        {activeCmd && (
                          <div className="pl-0 md:pl-7 min-w-0">
                            {renderCmdBox(activeCmd, step.commandLabel || "bash")}
                          </div>
                        )}

                        <div className="pl-0 md:pl-7 text-xs md:text-[11px] text-zinc-500 dark:text-zinc-400 break-words">
                          <span className="font-medium text-zinc-700 dark:text-zinc-300">
                            Expected result:
                          </span>{" "}
                          {step.expectedResult}
                        </div>
                      </div>
                    );
                  })}
                </div>

                {repo.dependencies.length > 0 && (
                  <div className="space-y-3 pt-2">
                    <div className="text-xs font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                      Dependencies ({repo.dependencies.length})
                    </div>
                    <div className="overflow-x-auto rounded-2xl border border-zinc-900/[0.08] dark:border-white/[0.08] bg-[#fcfcfd] dark:bg-[#17171a]">
                      <table className="w-full text-left border-collapse text-xs">
                        <thead className="bg-[#f5f5f7] dark:bg-[#212124] border-b border-zinc-900/[0.07] dark:border-white/[0.07]">
                          <tr>
                            <th className="px-4 py-2.5 font-semibold text-zinc-700 dark:text-zinc-200">
                              Name
                            </th>
                            <th className="px-4 py-2.5 font-semibold text-zinc-700 dark:text-zinc-200">
                              Version
                            </th>
                            <th className="px-4 py-2.5 font-semibold text-zinc-700 dark:text-zinc-200 text-right">
                              Manifest
                            </th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-zinc-900/[0.06] dark:divide-white/[0.06]">
                          {repo.dependencies.map((dep, idx) => (
                            <tr
                              key={`${dep.source}-${dep.name}-${idx}`}
                              className="hover:bg-zinc-900/[0.02] dark:hover:bg-white/[0.02]"
                            >
                              <td className="px-4 py-2 font-mono font-medium text-zinc-900 dark:text-[#ececf1]">
                                {dep.name}
                              </td>
                              <td className="px-4 py-2 font-mono text-zinc-600 dark:text-zinc-300">
                                {dep.version || "—"}
                              </td>
                              <td className="px-4 py-2 font-mono text-zinc-400 dark:text-zinc-500 text-right">
                                {dep.source}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </div>
            </div>
          );
        })() : (
          <div className="h-full overflow-y-auto p-6">
            <MarkdownRenderer content={currentMarkdown} />
          </div>
        )}
      </div>
    </div>
  );
};
