import { useState, useEffect, useCallback, useRef } from "react";
import { toast } from "sonner";
import { AnalyzedRepo } from "@/lib/repoAnalyzer";
import type { ProgressEvent } from "@/services/types";
import { AuthUser } from "@/hooks/useAuth";
import {
  fetchRemoteSessions,
  upsertRemoteSessions,
  deleteRemoteSession,
  markRemoteSessionDeleted,
  trimSessionForStorage,
} from "@/lib/workspaceSync";
import {
  MAX_SESSIONS,
  migrateSessions,
  sortSessions,
  enforceSessionLimit as enforceSessionLimitPure,
  mergeSessionLists,
} from "@/lib/sessionOrder";

export interface ChatCitation {
  path: string;
  startLine: number;
  endLine: number;
}

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  context?: string;
  thinkingSteps?: string[];
  citations?: ChatCitation[];
  model?: string;
  unverifiedNames?: string[];
  removedSentences?: number;
  errorCode?: string;
  progressSteps?: ProgressEvent[];
  durationMs?: number;
  createdAt: string;
}

export type ArtifactTabId = "summarize" | "visualize" | "readme" | "setup" | "techdebt" | "files";

export interface WorkspaceSession {
  id: string;
  repo: AnalyzedRepo;
  messages: ChatMessage[];
  activeArtifact: ArtifactTabId;
  createdAt: string;
  updatedAt?: string;
  pinned?: boolean;
  pinnedAt?: string | null;
}

const GUEST_STORAGE_KEY = "repoai-guest-sessions-v1";
const userStorageKey = (email: string) =>
  `repoai-workspace-sessions-v1-${email.trim().toLowerCase()}`;
const deletedStorageKey = (email: string) =>
  `repoai-deleted-sessions-v1-${email.trim().toLowerCase()}`;

function loadDeletedIds(email: string): string[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(deletedStorageKey(email));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((id) => typeof id === "string") : [];
  } catch {
    return [];
  }
}

function saveDeletedIds(email: string, ids: string[]) {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(deletedStorageKey(email), JSON.stringify(ids.slice(-100)));
  } catch {
    // ignore
  }
}

export function enforceSessionLimit(
  sessions: WorkspaceSession[],
  limit = MAX_SESSIONS
): { kept: WorkspaceSession[]; evicted: WorkspaceSession[]; allPinnedBlocked: boolean } {
  return enforceSessionLimitPure(sessions, limit);
}

function loadSessions(user: AuthUser | null): WorkspaceSession[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = user
      ? localStorage.getItem(userStorageKey(user.email))
      : sessionStorage.getItem(GUEST_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as WorkspaceSession[];
    if (!Array.isArray(parsed)) return [];
    const withIds = parsed.map((s, idx) => ({
      ...s,
      id: s.id || `migrated-${s.repo?.id || idx}-${idx}`,
    }));
    return sortSessions(migrateSessions(withIds));
  } catch {
    return [];
  }
}

function persistSessions(user: AuthUser | null, sessions: WorkspaceSession[]) {
  if (typeof window === "undefined") return;
  try {
    const { kept } = enforceSessionLimitPure(sessions, MAX_SESSIONS);
    const trimmed = kept.map(trimSessionForStorage);
    const serialized = JSON.stringify(trimmed);
    if (user) {
      localStorage.setItem(userStorageKey(user.email), serialized);
    } else {
      sessionStorage.setItem(GUEST_STORAGE_KEY, serialized);
    }
  } catch {
    // ignore storage quota errors
  }
}

function mergeSessions(
  remote: WorkspaceSession[],
  local: WorkspaceSession[],
  deletedIds: Set<string> = new Set()
): {
  merged: WorkspaceSession[];
  localOnly: WorkspaceSession[];
  evicted: WorkspaceSession[];
  allPinnedBlocked: boolean;
} {
  return mergeSessionLists(remote, local, deletedIds, MAX_SESSIONS);
}

export function useWorkspaceStore(user: AuthUser | null) {
  const [sessions, setSessions] = useState<WorkspaceSession[]>(() => loadSessions(user));
  const [activeSessionId, setActiveSessionId] = useState<string | null>(
    () => loadSessions(user)[0]?.id ?? null
  );
  const seqRef = useRef(0);
  const lastCreatedMsRef = useRef(0);
  const prevUserKeyRef = useRef<string>(user ? user.email.toLowerCase() : "__guest__");
  const sessionsRef = useRef<WorkspaceSession[]>(sessions);
  sessionsRef.current = sessions;

  // Reload sessions whenever auth state changes (Guest <-> Signed-in user)
  useEffect(() => {
    const prevKey = prevUserKeyRef.current;
    const nextKey = user ? user.email.toLowerCase() : "__guest__";
    if (prevKey !== nextKey) {
      prevUserKeyRef.current = nextKey;
      const loaded = loadSessions(user);

      // When signing in from Guest, merge guest sessions into the account and clear guest storage
      if (prevKey === "__guest__" && user) {
        const guestSessions = loadSessions(null);
        if (guestSessions.length > 0) {
          const deletedSet = new Set(loadDeletedIds(user.email));
          const { merged } = mergeSessions(loaded, guestSessions, deletedSet);
          sessionStorage.removeItem(GUEST_STORAGE_KEY);
          setSessions(merged);
          setActiveSessionId(merged[0]?.id ?? null);
          return;
        }
        sessionStorage.removeItem(GUEST_STORAGE_KEY);
      }

      setSessions(loaded);
      setActiveSessionId(loaded[0]?.id ?? null);
    }
  }, [user]);

  // Pull & merge remote Supabase sessions for signed-in users (cross-browser sync)
  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    let lastSyncAt = 0;

    const pullAndMerge = async (manual = false) => {
      const now = Date.now();
      if (!manual && now - lastSyncAt < 5000) return;
      lastSyncAt = now;

      const remoteResult = await fetchRemoteSessions();
      if (cancelled || !remoteResult) return;

      const localDeleted = loadDeletedIds(user.email);
      const mergedDeleted = Array.from(new Set([...localDeleted, ...remoteResult.deletedIds]));
      saveDeletedIds(user.email, mergedDeleted);
      const deletedSet = new Set(mergedDeleted);

      const { merged, localOnly, evicted } = mergeSessions(
        remoteResult.sessions,
        sessionsRef.current,
        deletedSet
      );
      setSessions(merged);
      setActiveSessionId((currActive) =>
        currActive && merged.some((s) => s.id === currActive)
          ? currActive
          : merged[0]?.id ?? null
      );

      if (localOnly.length > 0) {
        await upsertRemoteSessions(localOnly);
      }
      if (evicted.length > 0) {
        await Promise.all(evicted.map((s) => deleteRemoteSession(s.id)));
      }

      if (manual) {
        toast.success("Workspaces synced");
      }
    };

    void pullAndMerge(false);

    const onFocus = () => void pullAndMerge(false);
    const onVisibility = () => {
      if (document.visibilityState === "visible") void pullAndMerge(false);
    };
    const onManualSync = () => void pullAndMerge(true);

    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("repoai-sync-now", onManualSync);

    return () => {
      cancelled = true;
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("repoai-sync-now", onManualSync);
    };
  }, [user]);

  useEffect(() => {
    persistSessions(user, sessions);
  }, [user, sessions]);

  // Debounced sync of signed-in user sessions to Supabase
  useEffect(() => {
    if (!user || sessions.length === 0) return;
    const timer = window.setTimeout(() => {
      void upsertRemoteSessions(sessions);
    }, 600);
    return () => window.clearTimeout(timer);
  }, [user, sessions]);

  const activeSession =
    sessions.find((s) => s.id === activeSessionId) || sessions[0] || null;

  // Always create a brand-new chat session for each analysis
  const openRepoSession = useCallback(
    (repo: AnalyzedRepo, initialTab: ArtifactTabId = "summarize"): string | null => {
      const current = sessionsRef.current;
      if (current.length >= MAX_SESSIONS && current.every((s) => s.pinned)) {
        toast.error("All 15 sessions are pinned. Unpin one first.");
        return null;
      }

      const seq = ++seqRef.current;
      const createdMs = Math.max(Date.now(), lastCreatedMsRef.current + 1);
      lastCreatedMsRef.current = createdMs;
      const createdIso = new Date(createdMs).toISOString();
      const newSessionId = `session-${createdMs}-${seq}`;
      const welcomeMessage: ChatMessage = {
        id: `welcome-${createdMs}-${seq}`,
        role: "assistant",
        progressSteps: repo.analysisSteps,
        durationMs: repo.analysisDurationMs,
        content: `Indexed ${repo.fullName} (${repo.totalFiles} files, main language ${repo.mainLanguage || repo.language}).\n\nSummary, Code Map, README, Setup, and Tech Debt are ready on the right. Ask anything or type \`@\` to attach a file.`,
        createdAt: createdIso,
      };

      const newSession: WorkspaceSession = {
        id: newSessionId,
        repo,
        messages: [welcomeMessage],
        activeArtifact: initialTab,
        createdAt: createdIso,
        updatedAt: createdIso,
      };

      const { kept, evicted, allPinnedBlocked } = enforceSessionLimit(
        [newSession, ...current],
        MAX_SESSIONS
      );
      if (allPinnedBlocked) {
        toast.error("All 15 sessions are pinned. Unpin one first.");
        return null;
      }
      setSessions(kept);
      setActiveSessionId(newSessionId);
      if (user && evicted.length > 0) {
        evicted.forEach((s) => {
          void deleteRemoteSession(s.id);
        });
      }
      return newSessionId;
    },
    [user]
  );

  const updateSessionRepo = useCallback(
    (sessionId: string, updater: (repo: AnalyzedRepo) => AnalyzedRepo) => {
      const now = new Date().toISOString();
      setSessions((prev) =>
        prev.map((s) =>
          s.id === sessionId ? { ...s, repo: updater(s.repo), updatedAt: now } : s
        )
      );
    },
    []
  );

  const setActiveArtifact = useCallback(
    (tab: ArtifactTabId) => {
      if (!activeSession) return;
      const now = new Date().toISOString();
      setSessions((prev) =>
        prev.map((s) =>
          s.id === activeSession.id ? { ...s, activeArtifact: tab, updatedAt: now } : s
        )
      );
    },
    [activeSession]
  );

  const addMessage = useCallback((sessionId: string, message: ChatMessage) => {
    const now = new Date().toISOString();
    setSessions((prev) =>
      prev.map((s) =>
        s.id === sessionId
          ? { ...s, messages: [...s.messages, message], updatedAt: now }
          : s
      )
    );
  }, []);

  const updateMessage = useCallback(
    (sessionId: string, messageId: string, updater: (msg: ChatMessage) => ChatMessage) => {
      const now = new Date().toISOString();
      setSessions((prev) =>
        prev.map((s) =>
          s.id === sessionId
            ? {
                ...s,
                messages: s.messages.map((m) => (m.id === messageId ? updater(m) : m)),
                updatedAt: now,
              }
            : s
        )
      );
    },
    []
  );

  const toggleTechDebtResolved = useCallback((sessionId: string, debtId: string) => {
    const now = new Date().toISOString();
    setSessions((prev) =>
      prev.map((s) =>
        s.id === sessionId
          ? {
              ...s,
              repo: {
                ...s.repo,
                techDebtItems: s.repo.techDebtItems.map((item) =>
                  item.id === debtId ? { ...item, resolved: !item.resolved } : item
                ),
              },
              updatedAt: now,
            }
          : s
      )
    );
  }, []);

  const togglePinSession = useCallback((sessionId: string) => {
    const now = new Date().toISOString();
    setSessions((prev) =>
      sortSessions(
        prev.map((s) => {
          if (s.id !== sessionId) return s;
          const nextPinned = !s.pinned;
          return {
            ...s,
            pinned: nextPinned,
            pinnedAt: nextPinned ? now : undefined,
            updatedAt: now,
          };
        })
      )
    );
  }, []);

  const deleteSession = useCallback(
    (sessionId: string) => {
      setSessions((prev) => {
        const next = prev.filter((s) => s.id !== sessionId);
        if (activeSessionId === sessionId) {
          setActiveSessionId(next[0]?.id ?? null);
        }
        return next;
      });
      if (user) {
        const nextDeleted = Array.from(new Set([...loadDeletedIds(user.email), sessionId]));
        saveDeletedIds(user.email, nextDeleted);
        void markRemoteSessionDeleted(sessionId);
      }
    },
    [activeSessionId, user]
  );

  return {
    sessions,
    activeSession,
    activeSessionId,
    setActiveSessionId,
    openRepoSession,
    updateSessionRepo,
    setActiveArtifact,
    addMessage,
    updateMessage,
    toggleTechDebtResolved,
    togglePinSession,
    deleteSession,
  };
}
