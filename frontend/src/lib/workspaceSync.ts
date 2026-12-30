import { toast } from "sonner";
import { getValidSupabaseToken } from "@/hooks/useAuth";
import type { WorkspaceSession } from "@/hooks/useWorkspaceStore";
import { migrateSessions, sortSessions } from "@/lib/sessionOrder";

const RAW_SUPABASE_URL = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim();
const SUPABASE_URL = (() => {
  if (!RAW_SUPABASE_URL) return undefined;
  try {
    return new URL(RAW_SUPABASE_URL).origin;
  } catch {
    return RAW_SUPABASE_URL.replace(/\/rest\/v1\/?$/i, "").replace(/\/+$/, "");
  }
})();
const SUPABASE_ANON_KEY = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim();

let warnedErrorKey: string | null = null;

async function handleSyncFailure(res: Response, operation: string): Promise<string> {
  let bodyText = "";
  let code = "";
  let detail = res.statusText || `HTTP ${res.status}`;
  try {
    bodyText = await res.text();
    const parsed = JSON.parse(bodyText) as { code?: string; message?: string; hint?: string };
    code = parsed?.code || "";
    detail = parsed?.message || parsed?.hint || detail;
  } catch {
    // ignore non-JSON body
  }

  console.warn(`[RepoAI Sync] ${operation} failed (${res.status}):`, bodyText || res.statusText);

  if ((res.status === 404 || code === "PGRST205") && warnedErrorKey !== "missing-table") {
    warnedErrorKey = "missing-table";
    const msg = "Workspace sync table missing. Run supabase/workspace_sessions.sql in Supabase.";
    toast.error(msg);
    return msg;
  }
  if (res.status === 401 && warnedErrorKey !== "unauthorized") {
    warnedErrorKey = "unauthorized";
    const msg = "Session expired. Sign out and sign in again to sync workspaces across browsers.";
    toast.error(msg);
    return msg;
  }
  if (warnedErrorKey !== `http-${res.status}`) {
    warnedErrorKey = `http-${res.status}`;
    const msg = `Workspace sync error (${res.status}): ${detail}`;
    toast.error(msg);
    return msg;
  }

  return detail;
}

async function getAuthContext(): Promise<{
  url: string;
  anonKey: string;
  token: string;
  userId: string;
} | null> {
  if (typeof window === "undefined" || !SUPABASE_URL || !SUPABASE_ANON_KEY) return null;
  const token = await getValidSupabaseToken();
  if (!token) {
    if (localStorage.getItem("repoai-auth-user") && warnedErrorKey !== "missing-token") {
      warnedErrorKey = "missing-token";
      toast.error("Supabase session token missing. Sign out and sign in again to sync workspaces.");
    }
    return null;
  }
  const userId = getSupabaseUserId(token);
  if (!userId) return null;
  return { url: SUPABASE_URL, anonKey: SUPABASE_ANON_KEY, token, userId };
}

export function getSupabaseUserId(token: string): string | null {
  try {
    const parts = token.split(".");
    if (parts.length < 2) return null;
    const base64 = parts[1].replace(/-/g, "+").replace(/_/g, "/");
    const padded = base64.padEnd(base64.length + ((4 - (base64.length % 4)) % 4), "=");
    const payload = JSON.parse(atob(padded)) as { sub?: unknown };
    return typeof payload.sub === "string" && payload.sub ? payload.sub : null;
  } catch {
    return null;
  }
}

export function trimSessionForStorage(session: WorkspaceSession): WorkspaceSession {
  const trimmedInsights = session.repo.insights
    ? { ...session.repo.insights, fileDescriptions: undefined }
    : undefined;
  return {
    ...session,
    repo: {
      ...session.repo,
      rawFiles: undefined,
      insights: trimmedInsights,
      files: session.repo.files.slice(0, 150).map((f) => ({ ...f, content: undefined })),
    },
  };
}

export interface RemoteSessionsResult {
  sessions: WorkspaceSession[];
  deletedIds: string[];
}

export async function fetchRemoteSessions(): Promise<RemoteSessionsResult | null> {
  const ctx = await getAuthContext();
  if (!ctx) return null;

  try {
    const res = await fetch(
      `${ctx.url}/rest/v1/workspace_sessions?select=session_id,data&user_id=eq.${encodeURIComponent(
        ctx.userId
      )}&order=updated_at.desc&limit=50`,
      {
        headers: {
          Authorization: `Bearer ${ctx.token}`,
          apikey: ctx.anonKey,
        },
      }
    );
    if (!res.ok) {
      await handleSyncFailure(res, "fetchRemoteSessions");
      return null;
    }
    const rows = (await res.json()) as Array<{
      session_id: string;
      data: WorkspaceSession & { deletedAt?: string };
    }>;
    if (!Array.isArray(rows)) return null;

    const deletedIds: string[] = [];
    const sessions: WorkspaceSession[] = [];

    for (const r of rows) {
      if (!r?.data) continue;
      if (r.data.deletedAt) {
        deletedIds.push(r.data.id || r.session_id);
      } else if (r.data.repo) {
        sessions.push({
          ...r.data,
          id: r.data.id || r.session_id,
        });
      }
    }

    return { sessions: sortSessions(migrateSessions(sessions)).slice(0, 15), deletedIds };
  } catch (err) {
    console.warn("[RepoAI Sync] fetchRemoteSessions network error:", err);
    return null;
  }
}

export async function upsertRemoteSessions(sessions: WorkspaceSession[]): Promise<boolean> {
  const ctx = await getAuthContext();
  if (!ctx || sessions.length === 0) return false;

  const now = new Date().toISOString();
  const payload = sessions.slice(0, 15).map((s) => ({
    user_id: ctx.userId,
    session_id: s.id,
    data: trimSessionForStorage(s),
    updated_at: s.updatedAt || now,
  }));

  try {
    const res = await fetch(`${ctx.url}/rest/v1/workspace_sessions?on_conflict=user_id,session_id`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${ctx.token}`,
        apikey: ctx.anonKey,
        Prefer: "resolution=merge-duplicates",
      },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      await handleSyncFailure(res, "upsertRemoteSessions");
      return false;
    }
    return true;
  } catch (err) {
    console.warn("[RepoAI Sync] upsertRemoteSessions network error:", err);
    return false;
  }
}

export async function markRemoteSessionDeleted(sessionId: string): Promise<void> {
  const ctx = await getAuthContext();
  if (!ctx) return;

  const now = new Date().toISOString();
  try {
    const res = await fetch(`${ctx.url}/rest/v1/workspace_sessions?on_conflict=user_id,session_id`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${ctx.token}`,
        apikey: ctx.anonKey,
        Prefer: "resolution=merge-duplicates",
      },
      body: JSON.stringify([
        {
          user_id: ctx.userId,
          session_id: sessionId,
          data: { id: sessionId, deletedAt: now },
          updated_at: now,
        },
      ]),
    });
    if (!res.ok) {
      await handleSyncFailure(res, "markRemoteSessionDeleted");
    }
  } catch (err) {
    console.warn("[RepoAI Sync] markRemoteSessionDeleted network error:", err);
  }
}

export async function deleteRemoteSession(sessionId: string): Promise<void> {
  const ctx = await getAuthContext();
  if (!ctx) return;

  try {
    const res = await fetch(
      `${ctx.url}/rest/v1/workspace_sessions?user_id=eq.${encodeURIComponent(
        ctx.userId
      )}&session_id=eq.${encodeURIComponent(sessionId)}`,
      {
        method: "DELETE",
        headers: {
          Authorization: `Bearer ${ctx.token}`,
          apikey: ctx.anonKey,
        },
      }
    );
    if (!res.ok) {
      await handleSyncFailure(res, "deleteRemoteSession");
    }
  } catch (err) {
    console.warn("[RepoAI Sync] deleteRemoteSession network error:", err);
  }
}
