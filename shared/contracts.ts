import { defineRpc } from "@getpaseo/plugin";
import { z } from "zod";

/** Pseudo hash of the "Uncommitted Changes" row; also the worktree side of a comparison. */
export const UNCOMMITTED = "*";

export const commitSchema = z.object({
  hash: z.string(),
  parents: z.array(z.string()),
  author: z.string(),
  email: z.string(),
  /** Unix seconds. */
  date: z.number(),
  subject: z.string(),
  /** Stash selector, such as `stash@{0}`, when this row is a stash. */
  stash: z.string().optional(),
});
export type Commit = z.output<typeof commitSchema>;

export const refSchema = z.object({
  kind: z.enum(["head", "remote", "tag"]),
  /** Short name: `main`, `origin/main`, `v1.0`. */
  name: z.string(),
  hash: z.string(),
  /** Remote name for `remote` refs. */
  remote: z.string().optional(),
});
export type Ref = z.output<typeof refSchema>;

export const logRpc = defineRpc({
  name: "git-graph.log",
  input: z.object({
    cwd: z.string(),
    /** Short branch names to show. Empty shows every branch. */
    branches: z.array(z.string()),
    showRemotes: z.boolean(),
    maxCount: z.number().int().min(1).max(100000),
    order: z.enum(["date", "author-date", "topo"]).optional(),
    firstParent: z.boolean().optional(),
    showStashes: z.boolean().optional(),
    /** Only commits that touch this path. */
    path: z.string().optional(),
    /** Only commits whose author matches (git log --author). */
    author: z.string().optional(),
    /** Only commits whose message matches, case-insensitive (git log --grep). */
    grep: z.string().optional(),
  }),
  output: z.object({
    root: z.string(),
    head: z.string().nullable(),
    currentBranch: z.string().nullable(),
    commits: z.array(commitSchema),
    refs: z.array(refSchema),
    remotes: z.array(z.string()),
    /** Fetch URL of each remote. */
    remoteUrls: z.record(z.string(), z.string()),
    localBranches: z.array(z.string()),
    remoteBranches: z.array(z.string()),
    hasMore: z.boolean(),
    uncommitted: z.number(),
    /** Current branch against its upstream; null without an upstream. */
    tracking: z.object({ upstream: z.string(), ahead: z.number(), behind: z.number() }).nullable(),
  }),
});
export type LogOutput = z.output<typeof logRpc.output>;

export const fileChangeSchema = z.object({
  path: z.string(),
  oldPath: z.string().optional(),
  /** A, M, D, R, C, T, U (untracked). */
  status: z.string(),
  additions: z.number().nullable(),
  deletions: z.number().nullable(),
});
export type FileChange = z.output<typeof fileChangeSchema>;

export const detailsRpc = defineRpc({
  name: "git-graph.details",
  input: z.object({
    cwd: z.string(),
    /** Commit hash or UNCOMMITTED. */
    hash: z.string(),
    /** Compare `hash` against this commit instead of its first parent. */
    compareTo: z.string().optional(),
  }),
  output: z.object({
    commit: z
      .object({
        hash: z.string(),
        parents: z.array(z.string()),
        author: z.string(),
        email: z.string(),
        authorDate: z.number(),
        committer: z.string(),
        committerEmail: z.string(),
        commitDate: z.number(),
        body: z.string(),
      })
      .nullable(),
    /** The `from` side used for the file list and diffs; null means the empty tree. */
    from: z.string().nullable(),
    to: z.string(),
    files: z.array(fileChangeSchema),
  }),
});
export type DetailsOutput = z.output<typeof detailsRpc.output>;

export const diffRpc = defineRpc({
  name: "git-graph.diff",
  input: z.object({
    cwd: z.string(),
    from: z.string().nullable(),
    /** Commit hash or UNCOMMITTED for the working tree. */
    to: z.string(),
    path: z.string(),
    oldPath: z.string().optional(),
    untracked: z.boolean().optional(),
    /** Lines of context; null shows the whole file. */
    context: z.number().int().min(0).max(1000).nullable().optional(),
    ignoreWhitespace: z.boolean().optional(),
  }),
  output: z.object({ diff: z.string(), truncated: z.boolean() }),
});

export const statusFileSchema = z.object({
  path: z.string(),
  oldPath: z.string().optional(),
  /** Index status letter, or " " when nothing is staged. */
  staged: z.string(),
  /** Working tree status letter, "?" for untracked, " " when clean. */
  unstaged: z.string(),
});
export type StatusFile = z.output<typeof statusFileSchema>;

export const statusRpc = defineRpc({
  name: "git-graph.status",
  input: z.object({ cwd: z.string() }),
  output: z.object({
    files: z.array(statusFileSchema),
    /** Full message of HEAD, to prefill an amend. */
    headMessage: z.string(),
  }),
});

export const patchRpc = defineRpc({
  name: "git-graph.patch",
  input: z.object({ cwd: z.string(), hash: z.string() }),
  output: z.object({ patch: z.string() }),
});

export const mergeBaseRpc = defineRpc({
  name: "git-graph.merge-base",
  input: z.object({ cwd: z.string(), a: z.string(), b: z.string() }),
  output: z.object({ base: z.string(), tip: z.string() }),
});

/** Git output an AI prompt embeds, so the agent needs no tools or permissions. */
export const aiContextRpc = defineRpc({
  name: "git-graph.ai-context",
  input: z.discriminatedUnion("kind", [
    z.object({ cwd: z.string(), kind: z.literal("commit"), hash: z.string() }),
    z.object({ cwd: z.string(), kind: z.literal("changes") }),
    z.object({ cwd: z.string(), kind: z.literal("branch"), ref: z.string() }),
  ]),
  output: z.object({
    text: z.string(),
    truncated: z.boolean(),
    /** For `changes`: whether the context is the staged diff (otherwise all changes). */
    staged: z.boolean(),
    empty: z.boolean(),
  }),
});

export const tagDetailsRpc = defineRpc({
  name: "git-graph.tag-details",
  input: z.object({ cwd: z.string(), name: z.string() }),
  output: z.object({
    name: z.string(),
    hash: z.string(),
    annotated: z.boolean(),
    tagger: z.string(),
    email: z.string(),
    date: z.number(),
    message: z.string(),
  }),
});

export const fileAtRpc = defineRpc({
  name: "git-graph.file-at",
  input: z.object({
    cwd: z.string(),
    /** Commit hash or UNCOMMITTED for the working tree. */
    hash: z.string(),
    path: z.string(),
  }),
  output: z.object({ text: z.string(), binary: z.boolean(), truncated: z.boolean() }),
});

const stashSelector = z.string().regex(/^stash@\{\d+\}$/);

export const actionSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("checkoutBranch"), name: z.string() }),
  z.object({ type: z.literal("checkoutRemoteBranch"), remoteRef: z.string(), localName: z.string() }),
  z.object({ type: z.literal("checkoutCommit"), hash: z.string() }),
  z.object({ type: z.literal("createBranch"), name: z.string(), hash: z.string(), checkout: z.boolean() }),
  z.object({ type: z.literal("deleteBranch"), name: z.string(), force: z.boolean() }),
  z.object({ type: z.literal("renameBranch"), name: z.string(), newName: z.string() }),
  z.object({ type: z.literal("deleteRemoteBranch"), remote: z.string(), name: z.string() }),
  z.object({ type: z.literal("merge"), ref: z.string(), noFastForward: z.boolean(), squash: z.boolean() }),
  z.object({ type: z.literal("rebase"), ref: z.string() }),
  z.object({ type: z.literal("cherryPick"), hash: z.string(), noCommit: z.boolean() }),
  z.object({ type: z.literal("revert"), hash: z.string() }),
  z.object({ type: z.literal("reset"), hash: z.string(), mode: z.enum(["soft", "mixed", "hard"]) }),
  z.object({ type: z.literal("addTag"), name: z.string(), hash: z.string(), message: z.string() }),
  z.object({ type: z.literal("deleteTag"), name: z.string() }),
  z.object({ type: z.literal("pushTag"), name: z.string(), remote: z.string() }),
  z.object({ type: z.literal("pushBranch"), name: z.string(), remote: z.string(), setUpstream: z.boolean(), force: z.boolean() }),
  z.object({ type: z.literal("pull"), noFastForward: z.boolean() }),
  z.object({ type: z.literal("fetch"), prune: z.boolean(), remote: z.string().optional() }),
  z.object({ type: z.literal("stash"), message: z.string(), includeUntracked: z.boolean() }),
  z.object({ type: z.literal("resetUncommitted"), mode: z.enum(["mixed", "hard"]) }),
  z.object({ type: z.literal("clean") }),
  z.object({ type: z.literal("stashApply"), selector: stashSelector, reinstateIndex: z.boolean() }),
  z.object({ type: z.literal("stashPop"), selector: stashSelector, reinstateIndex: z.boolean() }),
  z.object({ type: z.literal("stashDrop"), selector: stashSelector }),
  z.object({ type: z.literal("stashBranch"), selector: stashSelector, name: z.string() }),
  z.object({ type: z.literal("dropCommit"), hash: z.string() }),
  z.object({ type: z.literal("addRemote"), name: z.string(), url: z.string(), fetch: z.boolean() }),
  z.object({ type: z.literal("removeRemote"), name: z.string() }),
  z.object({ type: z.literal("pruneRemote"), name: z.string() }),
  z.object({ type: z.literal("stageFiles"), paths: z.array(z.string()).min(1) }),
  z.object({ type: z.literal("unstageFiles"), paths: z.array(z.string()).min(1) }),
  z.object({ type: z.literal("discardFiles"), paths: z.array(z.string()), untracked: z.array(z.string()) }),
  z.object({ type: z.literal("commit"), message: z.string().min(1), amend: z.boolean() }),
  z.object({ type: z.literal("restoreFile"), hash: z.string(), path: z.string() }),
]);
export type GitAction = z.output<typeof actionSchema>;

export const actionRpc = defineRpc({
  name: "git-graph.action",
  input: z.object({ cwd: z.string(), action: actionSchema }),
  output: z.object({ ok: z.boolean(), message: z.string() }),
});
