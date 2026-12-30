export const MAX_SESSIONS = 15;

export interface SessionRepoLike {
  id?: string;
  fullName?: string;
  analyzedAt?: string;
  files?: Array<{ content?: string }>;
}

export interface SessionMessageLike {
  createdAt?: string;
}

export interface SessionLike {
  id: string;
  repo?: SessionRepoLike;
  messages?: SessionMessageLike[];
  createdAt?: string;
  updatedAt?: string;
  pinned?: boolean;
  pinnedAt?: string | null;
  deletedAt?: string;
}

const MIN_VALID_EPOCH_MS = Date.UTC(2020, 0, 1);
const MAX_VALID_EPOCH_MS = Date.UTC(2100, 0, 1);

export function isValidTimestamp(value: unknown): value is string {
  if (typeof value !== "string" || !value.trim()) return false;
  const ms = Date.parse(value);
  return Number.isFinite(ms);
}

export function toEpochMs(value: unknown): number {
  if (typeof value !== "string" || !value.trim()) return 0;
  const ms = Date.parse(value);
  return Number.isFinite(ms) ? ms : 0;
}

export function extractTimestampFromSessionId(id: string): number | null {
  if (typeof id !== "string" || !id) return null;
  const match = /^session-(\d{13})(?:-|$)/.exec(id);
  if (!match) return null;
  const ms = Number(match[1]);
  if (!Number.isFinite(ms) || ms < MIN_VALID_EPOCH_MS || ms > MAX_VALID_EPOCH_MS) {
    return null;
  }
  return ms;
}

function getIntrinsicCreatedAtMs(session: SessionLike): number | null {
  if (isValidTimestamp(session.createdAt)) {
    return Date.parse(session.createdAt);
  }
  const fromId = extractTimestampFromSessionId(session.id);
  if (fromId !== null) return fromId;
  if (isValidTimestamp(session.repo?.analyzedAt)) {
    return Date.parse(session.repo!.analyzedAt!);
  }
  if (isValidTimestamp(session.messages?.[0]?.createdAt)) {
    return Date.parse(session.messages![0]!.createdAt!);
  }
  if (isValidTimestamp(session.updatedAt)) {
    return Date.parse(session.updatedAt);
  }
  return null;
}

/**
 * Adds missing `createdAt` (and `pinnedAt` for pinned sessions) to legacy sessions
 * without shuffling their current visible order. Safe to run multiple times and
 * leaves tombstone rows ({ id, deletedAt }) untouched.
 */
export function migrateSessions<T extends SessionLike>(
  sessions: T[],
  nowMs: number = Date.now()
): T[] {
  if (!Array.isArray(sessions) || sessions.length === 0) return [];

  const intrinsicCreatedMs: Array<number | null> = sessions.map((s) => {
    if (!s || s.deletedAt) return null;
    return getIntrinsicCreatedAtMs(s);
  });

  const resolvedCreatedMs: Array<number | null> = [...intrinsicCreatedMs];
  let prevMs: number | null = null;

  for (let i = 0; i < sessions.length; i++) {
    const item = sessions[i];
    if (!item || item.deletedAt) continue;

    if (resolvedCreatedMs[i] !== null) {
      prevMs = resolvedCreatedMs[i];
      continue;
    }

    let nextIdx = -1;
    let nextMs: number | null = null;
    for (let j = i + 1; j < sessions.length; j++) {
      if (intrinsicCreatedMs[j] !== null) {
        nextIdx = j;
        nextMs = intrinsicCreatedMs[j];
        break;
      }
    }

    let assignedMs: number;
    if (prevMs !== null && nextMs !== null && prevMs > nextMs) {
      const gap = prevMs - nextMs;
      const steps = nextIdx - i + 1;
      assignedMs = prevMs - Math.max(1, Math.floor(gap / steps));
    } else if (prevMs !== null) {
      assignedMs = prevMs - 1000;
    } else if (nextMs !== null) {
      assignedMs = nextMs + (nextIdx - i) * 1000;
    } else {
      assignedMs = nowMs - i * 1000;
    }

    resolvedCreatedMs[i] = assignedMs;
    prevMs = assignedMs;
  }

  // Resolve missing pinnedAt for legacy pinned sessions in visible pinned order
  const pinnedIndices: number[] = [];
  for (let i = 0; i < sessions.length; i++) {
    const item = sessions[i];
    if (item && !item.deletedAt && item.pinned) {
      pinnedIndices.push(i);
    }
  }

  const resolvedPinnedMs = new Map<number, number>();
  let prevPinnedMs: number | null = null;
  for (let p = 0; p < pinnedIndices.length; p++) {
    const idx = pinnedIndices[p];
    const item = sessions[idx];
    if (isValidTimestamp(item.pinnedAt)) {
      const ms = Date.parse(item.pinnedAt);
      resolvedPinnedMs.set(idx, ms);
      prevPinnedMs = ms;
      continue;
    }

    let nextPinnedIdx = -1;
    let nextPinnedMs: number | null = null;
    for (let q = p + 1; q < pinnedIndices.length; q++) {
      const candidate = sessions[pinnedIndices[q]];
      if (isValidTimestamp(candidate.pinnedAt)) {
        nextPinnedIdx = q;
        nextPinnedMs = Date.parse(candidate.pinnedAt);
        break;
      }
    }

    let assignedPinnedMs: number;
    if (prevPinnedMs !== null && nextPinnedMs !== null && prevPinnedMs > nextPinnedMs) {
      assignedPinnedMs =
        prevPinnedMs - Math.max(1, Math.floor((prevPinnedMs - nextPinnedMs) / (nextPinnedIdx - p + 1)));
    } else if (prevPinnedMs !== null) {
      assignedPinnedMs = prevPinnedMs - 1000;
    } else if (nextPinnedMs !== null) {
      assignedPinnedMs = nextPinnedMs + (nextPinnedIdx - p) * 1000;
    } else {
      assignedPinnedMs = nowMs - p * 1000;
    }

    resolvedPinnedMs.set(idx, assignedPinnedMs);
    prevPinnedMs = assignedPinnedMs;
  }

  return sessions.map((s, idx) => {
    if (!s || s.deletedAt) return s;

    const createdAt = isValidTimestamp(s.createdAt)
      ? s.createdAt
      : new Date(resolvedCreatedMs[idx] ?? nowMs - idx * 1000).toISOString();

    if (s.pinned) {
      const pinnedAt = isValidTimestamp(s.pinnedAt)
        ? s.pinnedAt
        : new Date(resolvedPinnedMs.get(idx) ?? nowMs - idx * 1000).toISOString();
      if (s.createdAt === createdAt && s.pinnedAt === pinnedAt) {
        return s;
      }
      return { ...s, createdAt, pinnedAt };
    }

    if (s.createdAt === createdAt && s.pinnedAt === undefined) {
      return s;
    }
    return { ...s, createdAt, pinnedAt: undefined };
  });
}

/**
 * Deterministic sidebar sort:
 * 1. Pinned sessions first, ordered by `pinnedAt` descending (most recently pinned first).
 * 2. Unpinned sessions next, ordered by `createdAt` descending (newest created first).
 * Never sorts by `updatedAt`.
 */
export function sortSessions<T extends SessionLike>(sessions: T[]): T[] {
  return [...sessions].sort((a, b) => {
    const aPinned = Boolean(a.pinned);
    const bPinned = Boolean(b.pinned);
    if (aPinned !== bPinned) return aPinned ? -1 : 1;

    if (aPinned && bPinned) {
      const pinDiff = toEpochMs(b.pinnedAt) - toEpochMs(a.pinnedAt);
      if (pinDiff !== 0) return pinDiff;
    }

    const createdDiff = toEpochMs(b.createdAt) - toEpochMs(a.createdAt);
    if (createdDiff !== 0) return createdDiff;

    return b.id.localeCompare(a.id);
  });
}

/**
 * Enforces the max session limit by removing the oldest unpinned sessions.
 * Never deletes pinned sessions. If all slots are pinned, sets `allPinnedBlocked: true`.
 */
export function enforceSessionLimit<T extends SessionLike>(
  sessions: T[],
  limit: number = MAX_SESSIONS
): { kept: T[]; evicted: T[]; allPinnedBlocked: boolean } {
  const sorted = sortSessions(sessions);
  if (sorted.length <= limit) {
    return { kept: sorted, evicted: [], allPinnedBlocked: false };
  }

  const pinned = sorted.filter((s) => s.pinned);
  const unpinned = sorted.filter((s) => !s.pinned);

  if (pinned.length >= limit) {
    // All slots are occupied by pinned sessions; never delete any pinned session.
    return {
      kept: pinned,
      evicted: [],
      allPinnedBlocked: unpinned.length > 0 || pinned.length > limit,
    };
  }

  const remainingSlots = limit - pinned.length;
  const keptUnpinned = unpinned.slice(0, remainingSlots);
  const evicted = unpinned.slice(remainingSlots);
  return {
    kept: sortSessions([...pinned, ...keptUnpinned]),
    evicted,
    allPinnedBlocked: false,
  };
}

/**
 * Merges remote and local sessions using `updatedAt` (last write wins) for matching IDs,
 * preserving `createdAt` and in-memory local file contents. Does NOT deduplicate by repo name.
 */
export function mergeSessionLists<T extends SessionLike>(
  remote: T[],
  local: T[],
  deletedIds: Set<string> = new Set(),
  limit: number = MAX_SESSIONS
): { merged: T[]; localOnly: T[]; evicted: T[]; allPinnedBlocked: boolean } {
  const migratedRemote = migrateSessions(remote.filter((s) => s && !s.deletedAt && !deletedIds.has(s.id)));
  const migratedLocal = migrateSessions(local.filter((s) => s && !s.deletedAt && !deletedIds.has(s.id)));

  const localById = new Map<string, T>();
  for (const s of migratedLocal) {
    localById.set(s.id, s);
  }

  const seenIds = new Set<string>();
  const combined: T[] = [];

  for (const remoteSession of migratedRemote) {
    seenIds.add(remoteSession.id);
    const localMatch = localById.get(remoteSession.id);

    if (!localMatch) {
      combined.push(remoteSession);
      continue;
    }

    const remoteUpdatedMs = toEpochMs(remoteSession.updatedAt) || toEpochMs(remoteSession.createdAt);
    const localUpdatedMs = toEpochMs(localMatch.updatedAt) || toEpochMs(localMatch.createdAt);
    const winner = localUpdatedMs > remoteUpdatedMs ? localMatch : remoteSession;

    // Always preserve the original createdAt (prefer earliest valid if both exist)
    const remoteCreatedMs = toEpochMs(remoteSession.createdAt);
    const localCreatedMs = toEpochMs(localMatch.createdAt);
    const createdAt =
      remoteCreatedMs && localCreatedMs
        ? remoteCreatedMs <= localCreatedMs
          ? remoteSession.createdAt
          : localMatch.createdAt
        : remoteSession.createdAt || localMatch.createdAt;

    const localHasContent = localMatch.repo?.files?.some(
      (f) => typeof f.content === "string" && f.content.length > 0
    );

    if (localHasContent && winner.repo && localMatch.repo?.files) {
      combined.push({
        ...winner,
        createdAt,
        repo: {
          ...winner.repo,
          files: localMatch.repo.files,
        },
      });
    } else {
      combined.push({
        ...winner,
        createdAt,
      });
    }
  }

  const localOnly: T[] = [];
  for (const s of migratedLocal) {
    if (seenIds.has(s.id)) continue;
    seenIds.add(s.id);
    combined.push(s);
    localOnly.push(s);
  }

  const { kept, evicted, allPinnedBlocked } = enforceSessionLimit(combined, limit);
  const keptIds = new Set(kept.map((s) => s.id));
  return {
    merged: kept,
    localOnly: localOnly.filter((s) => keptIds.has(s.id)),
    evicted,
    allPinnedBlocked,
  };
}
