import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  MAX_SESSIONS,
  migrateSessions,
  sortSessions,
  enforceSessionLimit,
  mergeSessionLists,
  type SessionLike,
} from "./sessionOrder.ts";

function makeSession(
  id: string,
  fullName: string,
  overrides: Partial<SessionLike> = {}
): SessionLike {
  return {
    id,
    repo: { id: fullName, fullName },
    messages: [],
    createdAt: "2026-12-29T10:00:00.000Z",
    ...overrides,
  };
}

describe("sortSessions", () => {
  it("puts newest created session on top and older ones below", () => {
    const oldest = makeSession("s1", "owner/old", { createdAt: "2026-12-29T10:00:00.000Z" });
    const middle = makeSession("s2", "owner/mid", { createdAt: "2026-12-29T10:05:00.000Z" });
    const newest = makeSession("s3", "owner/new", { createdAt: "2026-12-29T10:10:00.000Z" });

    const sorted = sortSessions([oldest, newest, middle]);
    assert.deepEqual(
      sorted.map((s) => s.id),
      ["s3", "s2", "s1"]
    );
  });

  it("puts pinned sessions first ordered by pinnedAt descending", () => {
    const s1 = makeSession("s1", "owner/one", {
      createdAt: "2026-12-29T10:00:00.000Z",
      pinned: true,
      pinnedAt: "2026-12-29T11:00:00.000Z",
    });
    const s2 = makeSession("s2", "owner/two", {
      createdAt: "2026-12-29T10:05:00.000Z",
      pinned: true,
      pinnedAt: "2026-12-29T11:05:00.000Z",
    });
    const s3 = makeSession("s3", "owner/three", {
      createdAt: "2026-12-29T12:00:00.000Z",
    });

    const sorted = sortSessions([s1, s3, s2]);
    assert.deepEqual(
      sorted.map((s) => s.id),
      ["s2", "s1", "s3"]
    );
  });

  it("pinning moves to top of pinned; unpinning returns session to its creation-time slot", () => {
    const s1 = makeSession("s1", "owner/one", { createdAt: "2026-12-29T10:00:00.000Z" });
    const s2 = makeSession("s2", "owner/two", { createdAt: "2026-12-29T10:05:00.000Z" });
    const s3 = makeSession("s3", "owner/three", { createdAt: "2026-12-29T10:10:00.000Z" });

    // Pin s1 -> s1 moves to top
    const pinned = sortSessions([
      { ...s1, pinned: true, pinnedAt: "2026-12-29T11:00:00.000Z" },
      s2,
      s3,
    ]);
    assert.deepEqual(
      pinned.map((s) => s.id),
      ["s1", "s3", "s2"]
    );

    // Unpin s1 -> s1 returns to bottom (oldest createdAt)
    const unpinned = sortSessions(
      pinned.map((s) => (s.id === "s1" ? { ...s, pinned: false, pinnedAt: undefined } : s))
    );
    assert.deepEqual(
      unpinned.map((s) => s.id),
      ["s3", "s2", "s1"]
    );
  });

  it("updating updatedAt, repo name, or messages never changes sort order", () => {
    const oldest = makeSession("s1", "owner/old", {
      createdAt: "2026-12-29T10:00:00.000Z",
      updatedAt: "2026-12-29T10:00:00.000Z",
    });
    const newest = makeSession("s2", "owner/new", {
      createdAt: "2026-12-29T10:10:00.000Z",
      updatedAt: "2026-12-29T10:10:00.000Z",
    });

    // Simulate opening, renaming, receiving insights, or finishing streaming on oldest
    const mutatedOldest: SessionLike = {
      ...oldest,
      repo: { ...oldest.repo, fullName: "owner/renamed-old" },
      messages: [{ createdAt: "2026-12-29T12:00:00.000Z" }],
      updatedAt: "2026-12-29T12:00:00.000Z",
    };

    const sorted = sortSessions([mutatedOldest, newest]);
    assert.deepEqual(
      sorted.map((s) => s.id),
      ["s2", "s1"]
    );
  });

  it("allows re-analysing the same repo as a new entry on top without merging or replacing", () => {
    const first = makeSession("session-1767000000000-1", "owner/repo", {
      createdAt: "2026-12-29T10:00:00.000Z",
    });
    const other = makeSession("session-1767000060000-2", "owner/other", {
      createdAt: "2026-12-29T10:01:00.000Z",
    });
    const secondSame = makeSession("session-1767000120000-3", "owner/repo", {
      createdAt: "2026-12-29T10:02:00.000Z",
    });

    const sorted = sortSessions([first, other, secondSame]);
    assert.equal(sorted.length, 3);
    assert.deepEqual(
      sorted.map((s) => s.id),
      ["session-1767000120000-3", "session-1767000060000-2", "session-1767000000000-1"]
    );
  });
});

describe("enforceSessionLimit", () => {
  it("evicts the oldest unpinned session when over the 15-session limit", () => {
    const sessions: SessionLike[] = [];
    for (let i = 1; i <= 16; i++) {
      const mm = String(i).padStart(2, "0");
      sessions.push(
        makeSession(`s${i}`, `owner/repo-${i}`, {
          createdAt: `2026-12-29T10:${mm}:00.000Z`,
          // Pin the very oldest session s1
          pinned: i === 1,
          pinnedAt: i === 1 ? "2026-12-29T11:00:00.000Z" : undefined,
        })
      );
    }

    const { kept, evicted, allPinnedBlocked } = enforceSessionLimit(sessions, MAX_SESSIONS);
    assert.equal(allPinnedBlocked, false);
    assert.equal(kept.length, 15);
    assert.equal(evicted.length, 1);
    // s1 is pinned so s2 (the oldest unpinned) must be evicted
    assert.equal(evicted[0].id, "s2");
    assert.ok(kept.some((s) => s.id === "s1"));
    assert.ok(kept.some((s) => s.id === "s16"));
  });

  it("does not delete any session when all 15 slots are pinned", () => {
    const pinned15: SessionLike[] = [];
    for (let i = 1; i <= 15; i++) {
      const mm = String(i).padStart(2, "0");
      pinned15.push(
        makeSession(`p${i}`, `owner/pinned-${i}`, {
          createdAt: `2026-12-29T10:${mm}:00.000Z`,
          pinned: true,
          pinnedAt: `2026-12-29T11:${mm}:00.000Z`,
        })
      );
    }
    const candidate16 = makeSession("s16", "owner/new-unpinned", {
      createdAt: "2026-12-29T12:00:00.000Z",
    });

    const { kept, evicted, allPinnedBlocked } = enforceSessionLimit(
      [candidate16, ...pinned15],
      MAX_SESSIONS
    );
    assert.equal(allPinnedBlocked, true);
    assert.equal(evicted.length, 0);
    assert.equal(kept.length, 15);
    assert.ok(kept.every((s) => s.pinned));
  });
});

describe("migrateSessions", () => {
  it("extracts timestamps from id, repo.analyzedAt, messages[0].createdAt, or assigns decreasing order", () => {
    const idMs = Date.parse("2026-12-29T10:00:00.000Z");
    const fromId = { id: `session-${idMs}-1`, repo: { fullName: "owner/from-id" } };
    const fromAnalyzedAt = {
      id: "legacy-analyzed",
      repo: { fullName: "owner/analyzed", analyzedAt: "2026-12-28T09:00:00.000Z" },
    };
    const fromMsg = {
      id: "legacy-msg",
      repo: { fullName: "owner/msg" },
      messages: [{ createdAt: "2026-12-28T08:00:00.000Z" }],
    };
    const noTsA = { id: "legacy-a", repo: { fullName: "owner/a" } };
    const noTsB = { id: "legacy-b", repo: { fullName: "owner/b" } };

    const migrated = migrateSessions(
      [fromId, fromAnalyzedAt, fromMsg, noTsA, noTsB],
      1767001000000
    );

    assert.equal(migrated[0].createdAt, new Date(idMs).toISOString());
    assert.equal(migrated[1].createdAt, "2026-12-28T09:00:00.000Z");
    assert.equal(migrated[2].createdAt, "2026-12-28T08:00:00.000Z");
    assert.ok(Date.parse(migrated[3].createdAt!) > Date.parse(migrated[4].createdAt!));
    assert.ok(Date.parse(migrated[2].createdAt!) > Date.parse(migrated[3].createdAt!));

    // Preserves visible order when sorted
    assert.deepEqual(
      sortSessions(migrated).map((s) => s.id),
      [fromId.id, fromAnalyzedAt.id, fromMsg.id, noTsA.id, noTsB.id]
    );

    // Idempotent: running twice produces identical output
    const migratedTwice = migrateSessions(migrated, 1767002000000);
    assert.deepEqual(migratedTwice, migrated);
  });

  it("leaves tombstone rows untouched", () => {
    const tombstone = { id: "session-deleted-1", deletedAt: "2026-12-29T10:00:00.000Z" };
    const normal = { id: "legacy-1", repo: { fullName: "owner/one" } };
    const migrated = migrateSessions([tombstone, normal], 1767001000000);

    assert.deepEqual(migrated[0], tombstone);
    assert.ok(migrated[1].createdAt);
  });
});

describe("mergeSessionLists", () => {
  it("merges remote and local deterministically using updatedAt LWW without reordering or repo-name dedup", () => {
    const remote = [
      makeSession("s1", "owner/same", {
        createdAt: "2026-12-29T10:00:00.000Z",
        updatedAt: "2026-12-29T10:05:00.000Z",
        pinned: false,
      }),
      makeSession("s2", "owner/other", {
        createdAt: "2026-12-29T10:02:00.000Z",
        updatedAt: "2026-12-29T10:02:00.000Z",
      }),
    ];
    const local = [
      makeSession("s1", "owner/same", {
        createdAt: "2026-12-29T10:00:00.000Z",
        updatedAt: "2026-12-29T10:10:00.000Z",
        pinned: true,
        pinnedAt: "2026-12-29T10:10:00.000Z",
        repo: { id: "owner/same", fullName: "owner/same", files: [{ content: "local-secret-in-memory" }] },
      }),
      // Re-analysed same repo locally with a new session id
      makeSession("s3", "owner/same", {
        createdAt: "2026-12-29T10:12:00.000Z",
        updatedAt: "2026-12-29T10:12:00.000Z",
      }),
    ];

    const { merged, localOnly } = mergeSessionLists(remote, local);
    assert.deepEqual(
      merged.map((s) => s.id),
      ["s1", "s3", "s2"]
    );
    assert.equal(merged[0].pinned, true);
    assert.equal(merged[0].repo?.files?.[0]?.content, "local-secret-in-memory");
    assert.deepEqual(
      localOnly.map((s) => s.id),
      ["s3"]
    );
  });
});
