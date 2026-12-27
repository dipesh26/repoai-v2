import { useState, useRef, useEffect } from "react";
import {
  ArrowUp,
  Square,
  Sparkles,
  FileCode,
  X,
  ChevronDown,
  ChevronRight,
  Copy,
  Check,
  Search,
  Layers,
  Code,
  GitBranch,
  Cpu,
  RotateCcw,
  Plus,
  User,
} from "lucide-react";
import { AnalyzedRepo, analyzeGitHubRepo } from "@/lib/repoAnalyzer";
import { ChatStreamError, streamChatResponse } from "@/lib/aiClient";
import { ChatCitation, ChatMessage } from "@/hooks/useWorkspaceStore";
import { MarkdownRenderer } from "./MarkdownRenderer";
import { toast } from "sonner";

interface WorkspaceChatProps {
  sessionId?: string;
  repo: AnalyzedRepo;
  messages: ChatMessage[];
  onAddMessage: (msg: ChatMessage) => void;
  onUpdateMessage: (msgId: string, updater: (msg: ChatMessage) => ChatMessage) => void;
  onUpdateRepo?: (repo: AnalyzedRepo) => void;
  onOpenCitation?: (path: string, startLine: number, endLine?: number) => void;
  externalPrompt?: { file?: string; message: string; autoSend: boolean } | null;
  onClearExternalPrompt?: () => void;
}

const QUICK_PROMPTS = [
  { label: "Explain architecture", icon: Layers },
  { label: "Find issues & tech debt", icon: Search },
  { label: "Show key dependencies", icon: GitBranch },
  { label: "Suggest code improvements", icon: Code },
];

function mergeCitations(citations: ChatCitation[]): ChatCitation[] {
  const result: ChatCitation[] = [];
  for (const raw of citations) {
    const startLine = Math.min(raw.startLine, raw.endLine);
    const endLine = Math.max(raw.startLine, raw.endLine);
    const incoming: ChatCitation = { path: raw.path, startLine, endLine };
    let merged = false;

    for (let i = 0; i < result.length; i++) {
      const existing = result[i];
      if (existing.path !== incoming.path) continue;
      if (incoming.startLine <= existing.endLine && incoming.endLine >= existing.startLine) {
        result[i] = {
          path: existing.path,
          startLine: Math.min(existing.startLine, incoming.startLine),
          endLine: Math.max(existing.endLine, incoming.endLine),
        };
        merged = true;
        break;
      }
    }

    if (!merged) {
      result.push(incoming);
    }
  }
  return result;
}

export const WorkspaceChat = ({
  sessionId,
  repo,
  messages,
  onAddMessage,
  onUpdateMessage,
  onUpdateRepo,
  onOpenCitation,
  externalPrompt,
  onClearExternalPrompt,
}: WorkspaceChatProps) => {
  const [input, setInput] = useState("");
  const [contextFile, setContextFile] = useState<string | null>(null);
  const [isStreaming, setIsStreaming] = useState(false);
  const [expandedThinking, setExpandedThinking] = useState<Record<string, boolean>>({});
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [mentionQuery, setMentionQuery] = useState<string | null>(null);
  const [mentionIndex, setMentionIndex] = useState(0);
  const [consentedFolders, setConsentedFolders] = useState<Record<string, boolean>>({});
  const [pendingConsent, setPendingConsent] = useState<{
    text: string;
    fileCtx?: string;
    historyOverride?: ChatMessage[];
    clearInput?: boolean;
  } | null>(null);

  const isLocalRepo = repo.source === "local";
  const hasLocalContents =
    !isLocalRepo || repo.files.some((f) => typeof f.content === "string" && f.content.length > 0);
  const folderConsentKey = sessionId || repo.id;
  const isChatDisabled = isLocalRepo && !hasLocalContents;

  const scrollRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const isStreamingRef = useRef(false);
  const lastExternalPromptRef = useRef<typeof externalPrompt>(null);
  const msgSeqRef = useRef(0);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
      abortRef.current = null;
      isStreamingRef.current = false;
      setIsStreaming(false);
    };
  }, [sessionId, repo.id]);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, isStreaming]);

  useEffect(() => {
    if (textareaRef.current) {
      textareaRef.current.style.height = "auto";
      textareaRef.current.style.height = `${Math.min(textareaRef.current.scrollHeight, 160)}px`;
    }
  }, [input]);

  const executeSendMessage = async (text: string, fileCtx?: string, historyOverride?: ChatMessage[]) => {
    const trimmed = text.trim();
    if (!trimmed || isStreamingRef.current) return;

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    isStreamingRef.current = true;

    const seq = ++msgSeqRef.current;
    const activeCtx = fileCtx || contextFile || undefined;
    const historySource = historyOverride ?? messages;
    const history = historySource
      .filter((m) => (m.role === "user" || m.role === "assistant") && m.content.trim().length > 0)
      .slice(-8)
      .map((m) => ({
        role: m.role,
        content: m.content.slice(0, 4000),
      }));

    const userMsg: ChatMessage = {
      id: `user-${Date.now()}-${seq}`,
      role: "user",
      content: trimmed,
      context: activeCtx,
      createdAt: new Date().toISOString(),
    };

    const assistantId = `ai-${Date.now()}-${seq}`;
    const assistantMsg: ChatMessage = {
      id: assistantId,
      role: "assistant",
      content: "",
      thinkingSteps: [],
      citations: [],
      createdAt: new Date().toISOString(),
    };

    onAddMessage(userMsg);
    onAddMessage(assistantMsg);
    setContextFile(null);
    setIsStreaming(true);

    let accumulatedContent = "";
    const collectedSteps: string[] = [];
    const collectedCitations: ChatCitation[] = [];

    const runChatAttempt = async (targetRepo: AnalyzedRepo, hasRetriedNotIndexed: boolean): Promise<void> => {
      for await (const event of streamChatResponse(trimmed, targetRepo, {
        sessionId: sessionId || "",
        fileContext: activeCtx,
        history,
        signal: controller.signal,
      })) {
        if (event.type === "thinking") {
          if (event.content) {
            collectedSteps.push(event.content);
            const stepsSnapshot = [...collectedSteps];
            onUpdateMessage(assistantId, (m) => ({
              ...m,
              thinkingSteps: stepsSnapshot,
            }));
          }
        } else if (event.type === "token") {
          accumulatedContent += event.content;
          const contentSnapshot = accumulatedContent;
          onUpdateMessage(assistantId, (m) => ({
            ...m,
            content: contentSnapshot,
          }));
        } else if (event.type === "citation") {
          const nextCitations = mergeCitations([
            ...collectedCitations,
            {
              path: event.path,
              startLine: event.startLine,
              endLine: event.endLine,
            },
          ]);
          collectedCitations.splice(0, collectedCitations.length, ...nextCitations);
          const citationsSnapshot = [...collectedCitations];
          onUpdateMessage(assistantId, (m) => ({
            ...m,
            citations: citationsSnapshot,
          }));
        } else if (event.type === "check") {
          onUpdateMessage(assistantId, (m) => ({
            ...m,
            unverifiedNames: event.unverifiedNames,
            removedSentences: event.removedSentences,
          }));
        } else if (event.type === "done") {
          onUpdateMessage(assistantId, (m) => ({
            ...m,
            model: event.model,
          }));
        } else if (event.type === "error") {
          if (event.code === "not_indexed" && !hasRetriedNotIndexed && targetRepo.source !== "local") {
            collectedSteps.push("Commit not indexed yet. Re-analyzing repository...");
            const stepsSnapshot = [...collectedSteps];
            onUpdateMessage(assistantId, (m) => ({
              ...m,
              thinkingSteps: stepsSnapshot,
            }));

            const freshRepo = await analyzeGitHubRepo(
              targetRepo.url || targetRepo.fullName,
              controller.signal
            );
            onUpdateRepo?.(freshRepo);

            accumulatedContent = "";
            collectedCitations.length = 0;
            onUpdateMessage(assistantId, (m) => ({
              ...m,
              content: "",
              citations: [],
            }));
            await runChatAttempt(freshRepo, true);
            return;
          }

          throw new ChatStreamError(event.message || "Chat request failed.", {
            code: event.code,
          });
        }
      }
    };

    try {
      await runChatAttempt(repo, false);
    } catch (err) {
      if (!controller.signal.aborted) {
        const errMsg = err instanceof Error ? err.message : "Failed to generate response.";
        toast.error(errMsg);
        onUpdateMessage(assistantId, (m) => ({
          ...m,
          content: accumulatedContent
            ? `${accumulatedContent}\n\n> **Error:** ${errMsg}`
            : `**Error:** ${errMsg}`,
        }));
      }
    } finally {
      isStreamingRef.current = false;
      setIsStreaming(false);
      abortRef.current = null;
    }
  };

  const sendMessage = (
    text: string,
    fileCtx?: string,
    historyOverride?: ChatMessage[],
    clearInputOnSend = false
  ) => {
    const trimmed = text.trim();
    if (!trimmed || isStreamingRef.current) return;

    if (isChatDisabled) {
      toast.info("Upload the folder again to chat");
      return;
    }

    if (isLocalRepo && !consentedFolders[folderConsentKey]) {
      setPendingConsent({
        text: trimmed,
        fileCtx,
        historyOverride,
        clearInput: clearInputOnSend,
      });
      return;
    }

    if (clearInputOnSend) {
      setInput("");
    }
    void executeSendMessage(trimmed, fileCtx, historyOverride);
  };

  const handleAllowConsent = () => {
    if (!pendingConsent) return;
    const pending = pendingConsent;
    setConsentedFolders((prev) => ({ ...prev, [folderConsentKey]: true }));
    setPendingConsent(null);
    if (pending.clearInput) {
      setInput("");
    }
    void executeSendMessage(pending.text, pending.fileCtx, pending.historyOverride);
  };

  const handleCancelConsent = () => {
    setPendingConsent(null);
  };

  useEffect(() => {
    if (!externalPrompt || externalPrompt === lastExternalPromptRef.current) return;
    lastExternalPromptRef.current = externalPrompt;

    if (externalPrompt.autoSend) {
      sendMessage(externalPrompt.message, externalPrompt.file);
    } else {
      if (externalPrompt.file) setContextFile(externalPrompt.file);
      setInput(externalPrompt.message);
      setTimeout(() => textareaRef.current?.focus(), 50);
    }
    onClearExternalPrompt?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [externalPrompt]);

  const mentionMatches =
    mentionQuery !== null
      ? repo.files
        .filter((f) => f.path.toLowerCase().includes(mentionQuery.toLowerCase()))
        .slice(0, 6)
      : [];

  const handleInputChange = (val: string) => {
    setInput(val);
    const atMatch = val.match(/@([^\n@]*)$/);
    if (atMatch) {
      setMentionQuery(atMatch[1]);
      setMentionIndex(0);
    } else {
      setMentionQuery(null);
    }
  };

  const selectMention = (filePath: string) => {
    setContextFile(filePath);
    setInput((prev) => prev.replace(/@[^\n@]*$/, "").trimEnd());
    setMentionQuery(null);
    textareaRef.current?.focus();
  };

  const handleStop = () => {
    abortRef.current?.abort();
    setIsStreaming(false);
  };

  const handleCopyMessage = (id: string, content: string) => {
    navigator.clipboard.writeText(content);
    setCopiedId(id);
    toast.success("Response copied");
    setTimeout(() => setCopiedId(null), 1500);
  };

  const handleRegenerate = (msgIndex: number) => {
    if (isStreaming || isChatDisabled) return;
    for (let i = msgIndex - 1; i >= 0; i--) {
      if (messages[i].role === "user") {
        sendMessage(messages[i].content, messages[i].context, messages.slice(0, i));
        return;
      }
    }
  };

  return (
    <div className="h-full min-h-0 flex flex-col bg-[#f5f5f7] dark:bg-[#18181b] overflow-hidden">
      {/* Chat Thread: User Right, AI Left */}
      <div ref={scrollRef} className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden overscroll-contain px-4 md:px-6 py-4 md:py-6">
        <div className="max-w-[720px] mx-auto space-y-5 md:space-y-6">
          {messages.map((msg, idx) => {
            const isUser = msg.role === "user";
            const isThinkingOpen = expandedThinking[msg.id] ?? false;

            if (isUser) {
              return (
                <div key={msg.id} className="w-full min-w-0 flex justify-end">
                  <div className="max-w-[90%] md:max-w-[85%] rounded-2xl rounded-tr-sm bg-[#e9e9ec] dark:bg-[#2a2a2e] border border-zinc-900/[0.06] dark:border-white/[0.06] px-3.5 py-2.5 md:px-4 md:py-3 flex flex-row-reverse items-start gap-2 md:gap-3 min-w-0">
                    <div className="w-6 h-6 rounded-full bg-zinc-900/10 dark:bg-white/10 text-zinc-700 dark:text-zinc-200 flex items-center justify-center shrink-0 mt-0.5">
                      <User size={13} />
                    </div>
                    <div className="min-w-0 space-y-1.5">
                      {msg.context && (
                        <div className="flex justify-end">
                          <span className="max-w-full inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs md:text-[11px] font-mono bg-[#fcfcfd] dark:bg-[#18181b] text-blue-600 dark:text-blue-400 border border-zinc-900/[0.08] dark:border-white/[0.08] overflow-hidden">
                            <FileCode size={11} className="shrink-0" />
                            <span className="truncate">{msg.context}</span>
                          </span>
                        </div>
                      )}
                      <p className="text-[15px] leading-[1.5] md:text-sm md:leading-relaxed text-zinc-900 dark:text-[#ececf1] whitespace-pre-wrap break-words [overflow-wrap:anywhere]">
                        {msg.content}
                      </p>
                    </div>
                  </div>
                </div>
              );
            }

            return (
              <div key={msg.id} className="w-full min-w-0">
                <div className="group w-full flex items-start gap-2 md:gap-3 min-w-0">
                  <div className="w-6 h-6 md:w-7 md:h-7 rounded-lg bg-blue-600/10 dark:bg-blue-500/15 border border-blue-500/20 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0 mt-0.5">
                    <Sparkles size={13} />
                  </div>

                  <div className="flex-1 min-w-0">
                    {/* Collapsible Real Analysis Step List or Live Thinking Steps */}
                    {msg.progressSteps && msg.progressSteps.length > 0 ? (
                      <div className="mb-2">
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedThinking((p) => ({ ...p, [msg.id]: !isThinkingOpen }))
                          }
                          className="inline-flex items-center gap-1.5 text-[11px] font-medium text-zinc-500 dark:text-zinc-400 hover:text-zinc-800 dark:hover:text-zinc-200 transition-colors"
                        >
                          <Cpu size={12} className="text-blue-500" />
                          <span>
                            Analysed in{" "}
                            {typeof msg.durationMs === "number"
                              ? `${(msg.durationMs / 1000).toFixed(1)} s`
                              : "0.0 s"}
                          </span>
                          {isThinkingOpen ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
                        </button>
                        {isThinkingOpen && (
                          <div className="mt-2 pl-3 border-l border-zinc-300 dark:border-zinc-700 space-y-1">
                            {msg.progressSteps.map((step, sIdx) => {
                              const stepSec =
                                typeof step.startedAt === "number" &&
                                typeof step.endedAt === "number"
                                  ? `${((step.endedAt - step.startedAt) / 1000).toFixed(1)} s`
                                  : null;
                              return (
                                <div
                                  key={`${step.stage}-${sIdx}`}
                                  className="text-[11px] font-mono text-zinc-500 dark:text-zinc-400 flex items-baseline justify-between gap-2"
                                >
                                  <span className="min-w-0 break-words">
                                    • {step.label}
                                    {step.status === "skipped"
                                      ? ` (skipped: ${step.detail || "not applicable"})`
                                      : step.detail
                                      ? ` - ${step.detail}`
                                      : ""}
                                  </span>
                                  {stepSec && (
                                    <span className="shrink-0 text-[10px] text-zinc-400 tabular-nums">
                                      {stepSec}
                                    </span>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    ) : (
                      msg.thinkingSteps &&
                      msg.thinkingSteps.length > 0 && (
                        <div className="mb-2">
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedThinking((p) => ({ ...p, [msg.id]: !isThinkingOpen }))
                            }
                            className="inline-flex items-center gap-1.5 text-[11px] font-medium text-zinc-500 dark:text-zinc-400 hover:text-zinc-800 dark:hover:text-zinc-200 transition-colors"
                          >
                            <Cpu size={12} className="text-blue-500" />
                            <span>Thought process ({msg.thinkingSteps.length} steps)</span>
                            {isThinkingOpen ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
                          </button>
                          {isThinkingOpen && (
                            <div className="mt-2 pl-3 border-l border-zinc-300 dark:border-zinc-700 space-y-1">
                              {msg.thinkingSteps.map((step, sIdx) => (
                                <div
                                  key={sIdx}
                                  className="text-[11px] font-mono text-zinc-500 dark:text-zinc-400"
                                >
                                  • {step}
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      )
                    )}

                    {/* Message Body */}
                    {msg.content ? (
                      <div className="min-w-0 w-full [overflow-wrap:anywhere] text-[15px] leading-[1.5] md:text-sm space-y-2">
                        <MarkdownRenderer content={msg.content} />
                        {msg.citations && msg.citations.length > 0 && (
                          <div className="flex flex-wrap gap-1.5 pt-1">
                            {mergeCitations(msg.citations).map((cite, cIdx) => {
                              const fileName = cite.path.split("/").pop() || cite.path;
                              const lineLabel =
                                cite.endLine > cite.startLine
                                  ? `${cite.startLine}-${cite.endLine}`
                                  : `${cite.startLine}`;
                              return (
                                <button
                                  key={`${cite.path}:${cite.startLine}-${cite.endLine}-${cIdx}`}
                                  type="button"
                                  onClick={() => onOpenCitation?.(cite.path, cite.startLine, cite.endLine)}
                                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-mono bg-blue-500/10 hover:bg-blue-500/20 text-blue-600 dark:text-blue-400 border border-blue-500/20 transition-colors"
                                  title={cite.path}
                                >
                                  <FileCode size={11} className="shrink-0" />
                                  <span className="truncate max-w-[220px]">
                                    {fileName}:{lineLabel}
                                  </span>
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    ) : (
                      <div className="flex items-center gap-2 text-xs text-zinc-400 py-1">
                        <Sparkles size={13} className="animate-pulse text-blue-500" />
                        <span>Thinking...</span>
                      </div>
                    )}

                    {/* Hover Actions */}
                    {msg.content && (
                      <div className="mt-2 flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                        <button
                          type="button"
                          onClick={() => handleCopyMessage(msg.id, msg.content)}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] text-zinc-500 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-200/60 dark:hover:bg-white/[0.06] transition-colors"
                        >
                          {copiedId === msg.id ? (
                            <Check size={12} className="text-emerald-500" />
                          ) : (
                            <Copy size={12} />
                          )}
                          <span>{copiedId === msg.id ? "Copied" : "Copy"}</span>
                        </button>
                        {idx > 0 && (
                          <button
                            type="button"
                            onClick={() => handleRegenerate(idx)}
                            disabled={isStreaming}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] text-zinc-500 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-200/60 dark:hover:bg-white/[0.06] transition-colors disabled:opacity-40"
                          >
                            <RotateCcw size={12} />
                            <span>Regenerate</span>
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Local folder reload notice */}
      {isChatDisabled && (
        <div className="shrink-0 px-4 md:px-6 pb-2">
          <div className="max-w-3xl mx-auto rounded-xl bg-amber-500/10 border border-amber-500/20 px-3.5 py-2.5 text-xs text-amber-700 dark:text-amber-300">
            Upload the folder again to chat
          </div>
        </div>
      )}

      {/* Local folder consent prompt */}
      {pendingConsent && (
        <div
          className="fixed inset-0 z-[120] flex items-center justify-center bg-black/50 backdrop-blur-sm p-4"
          onClick={handleCancelConsent}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="local-chat-consent-text"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-[420px] rounded-2xl bg-[#fcfcfd] dark:bg-[#212124] border border-zinc-900/[0.1] dark:border-white/[0.1] shadow-2xl p-5 space-y-4"
          >
            <p
              id="local-chat-consent-text"
              className="text-sm leading-relaxed text-zinc-800 dark:text-[#ececf1]"
            >
              Up to 5 of your files are sent to the RepoAI server, and parts of them to Groq or
              Google. Do not use this for private or client code.
            </p>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={handleCancelConsent}
                className="px-3.5 py-1.5 rounded-lg text-xs font-medium text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200/70 dark:hover:bg-white/[0.08] transition-colors"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleAllowConsent}
                className="px-4 py-1.5 rounded-lg text-xs font-semibold bg-blue-600 hover:bg-blue-500 text-white transition-colors"
              >
                Allow
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Quick Prompts */}
      {!isChatDisabled && messages.length <= 2 && (
        <div className="shrink-0 px-4 md:px-6 pb-1.5 md:pb-2">
          <div className="max-w-3xl mx-auto relative">
            <div className="flex flex-nowrap md:flex-wrap gap-2 md:gap-1.5 overflow-x-auto md:overflow-visible snap-x snap-mandatory [scrollbar-width:none] [&::-webkit-scrollbar]:hidden pr-8 md:pr-0 py-1 md:py-0">
              {QUICK_PROMPTS.map((q) => (
                <button
                  key={q.label}
                  type="button"
                  onClick={() => sendMessage(q.label)}
                  disabled={isStreaming}
                  className="relative shrink-0 snap-start inline-flex items-center gap-1.5 h-9 md:h-auto px-3 md:py-1.5 rounded-full text-[13px] md:text-xs font-medium whitespace-nowrap bg-[#fcfcfd] dark:bg-[#212124] border border-zinc-900/[0.08] dark:border-white/[0.08] text-zinc-700 dark:text-zinc-200 hover:border-blue-500/40 hover:text-blue-600 dark:hover:text-blue-400 transition-colors before:content-[''] before:absolute before:-inset-y-1 before:inset-x-0 md:before:hidden"
                >
                  <q.icon size={12} className="shrink-0" />
                  <span>{q.label}</span>
                </button>
              ))}
            </div>
            <div className="pointer-events-none absolute right-0 top-0 bottom-0 w-8 bg-gradient-to-l from-[#f5f5f7] dark:from-[#18181b] to-transparent md:hidden" />
          </div>
        </div>
      )}

      {/* Claude-Style Multiline Composer */}
      <div className="shrink-0 px-4 pt-1.5 pb-[max(0.75rem,env(safe-area-inset-bottom))] md:p-4 md:pt-2 relative">
        <div className="max-w-3xl mx-auto relative">
          {/* @ File Mention Autocomplete */}
          {mentionQuery !== null && mentionMatches.length > 0 && (
            <div className="absolute bottom-full left-0 right-0 mb-2 rounded-xl bg-[#fcfcfd] dark:bg-[#212124] border border-zinc-900/[0.09] dark:border-white/[0.09] shadow-xl p-1.5 z-30">
              <div className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                Attach file context (↑↓ to navigate, Enter to select)
              </div>
              {mentionMatches.map((f, idx) => (
                <button
                  key={f.path}
                  type="button"
                  onClick={() => selectMention(f.path)}
                  className={`w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs font-mono text-left transition-colors ${idx === mentionIndex
                    ? "bg-blue-500/15 text-blue-600 dark:text-blue-400"
                    : "text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-white/[0.06]"
                    }`}
                >
                  <FileCode size={12} className="shrink-0 opacity-70" />
                  <span className="truncate">{f.path}</span>
                </button>
              ))}
            </div>
          )}

          <div className="rounded-2xl bg-[#fcfcfd] dark:bg-[#212124] border border-zinc-900/[0.09] dark:border-white/[0.09] focus-within:border-blue-500/50 shadow-sm transition-colors p-3">
            {contextFile && (
              <div className="mb-2 flex items-center">
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-mono bg-blue-500/10 text-blue-600 dark:text-blue-400 border border-blue-500/20">
                  <FileCode size={12} />
                  {contextFile}
                  <button
                    type="button"
                    onClick={() => setContextFile(null)}
                    className="ml-1 hover:text-blue-800 dark:hover:text-blue-200"
                  >
                    <X size={12} />
                  </button>
                </span>
              </div>
            )}

            <textarea
              ref={textareaRef}
              rows={1}
              value={input}
              disabled={isChatDisabled}
              onChange={(e) => handleInputChange(e.target.value)}
              onKeyDown={(e) => {
                if (isChatDisabled) return;
                if (mentionQuery !== null && mentionMatches.length > 0) {
                  if (e.key === "ArrowDown") {
                    e.preventDefault();
                    setMentionIndex((i) => (i + 1) % mentionMatches.length);
                    return;
                  }
                  if (e.key === "ArrowUp") {
                    e.preventDefault();
                    setMentionIndex((i) => (i - 1 + mentionMatches.length) % mentionMatches.length);
                    return;
                  }
                  if (e.key === "Enter") {
                    e.preventDefault();
                    selectMention(mentionMatches[mentionIndex].path);
                    return;
                  }
                  if (e.key === "Escape") {
                    e.preventDefault();
                    setMentionQuery(null);
                    return;
                  }
                }

                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  sendMessage(input, undefined, undefined, true);
                }
              }}
              placeholder={
                isChatDisabled
                  ? "Upload the folder again to chat"
                  : "Ask anything, @ to attach file"
              }
              className="w-full resize-none bg-transparent text-[15px] md:text-sm text-zinc-900 dark:text-[#ececf1] placeholder:text-zinc-400 focus:outline-none leading-relaxed max-h-[96px] md:max-h-40 disabled:opacity-50 disabled:cursor-not-allowed"
            />

            <div className="mt-2 pt-2 border-t border-zinc-900/[0.06] dark:border-white/[0.06] flex items-center justify-between">
              <button
                type="button"
                disabled={isChatDisabled}
                onClick={() => handleInputChange(`${input}@`)}
                title="Attach file"
                aria-label="Attach file"
                className="w-11 h-11 md:w-8 md:h-8 rounded-full flex items-center justify-center text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-white/[0.06] transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
              >
                <Plus size={18} className="md:w-4 md:h-4" />
              </button>

              {isStreaming ? (
                <button
                  type="button"
                  onClick={handleStop}
                  title="Stop generating"
                  className="inline-flex items-center gap-1.5 px-3.5 min-h-[44px] md:min-h-0 md:px-3 md:py-1.5 rounded-xl bg-red-500 hover:bg-red-600 text-white text-xs font-medium transition-colors"
                >
                  <Square size={12} fill="currentColor" />
                  <span>Stop</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    sendMessage(input, undefined, undefined, true);
                  }}
                  disabled={isChatDisabled || !input.trim()}
                  title="Send message"
                  aria-label="Send message"
                  className={`w-11 h-11 md:w-8 md:h-8 rounded-full flex items-center justify-center transition-colors ${!isChatDisabled && input.trim()
                    ? "bg-zinc-900 dark:bg-[#ececf1] text-white dark:text-zinc-900 hover:opacity-90"
                    : "bg-[#ededf0] dark:bg-[#2a2a2e] text-zinc-400 cursor-not-allowed"
                    }`}
                >
                  <ArrowUp size={17} className="md:w-[15px] md:h-[15px]" strokeWidth={2.2} />
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
