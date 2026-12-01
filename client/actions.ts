import type { Commit, GitAction, Ref } from "../shared/contracts";
import { UNCOMMITTED } from "../shared/contracts";
import type { AiContext } from "./ai";
import type { ActionDialogSpec } from "./dialogs";
import { commitWebUrl, pullRequestUrl, repoWeb, shortHash } from "./format";
import { type Menu, type MenuItem, separator } from "./menu";

export interface MenuContext {
  currentBranch: string | null;
  remotes: readonly string[];
  selected: string | null;
  commits: readonly Commit[];
  commitByHash: ReadonlyMap<string, Commit>;
  setDialog(spec: ActionDialogSpec): void;
  run(action: GitAction): void;
  copy(text: string, what: string): void;
  /** Show the diff from `base` to `target`. */
  compare(base: string, target: string): void;
  remoteUrls: Readonly<Record<string, string>>;
  openUrl(url: string): void;
  showTag(name: string): void;
  copyPatch(hash: string): void;
  /** Diff from the merge base of HEAD and `ref` to `ref`. */
  compareWithCurrent(ref: string): void;
  /** Asks a background agent; the answer shows in the AI panel. */
  askAi(title: string, instruction: string, context: AiContext): void;
}

export function createMenus(ctx: MenuContext) {
  const { selected, commits, commitByHash, setDialog, run } = ctx;
  const copy = ctx.copy;
  const data = { currentBranch: ctx.currentBranch, remotes: [...ctx.remotes] };
  const current = data?.currentBranch ?? null;
  const remotes = data?.remotes ?? [];
  const defaultRemote = remotes.includes("origin") ? "origin" : (remotes[0] ?? "");
  const remoteOptions = remotes.map((r) => ({ value: r, label: r }));

  const commitMenu = (hash: string): Menu => {
    const commit = commitByHash.get(hash);
    const short = shortHash(hash);
    if (commit?.stash) {
      const selector = commit.stash;
      return {
        title: `Stash ${selector}`,
        subtitle: commit.subject,
        items: [
          {
            id: "apply",
            label: "Apply stash…",
            icon: "ArchiveRestore",
            onPress: () =>
              setDialog({
                title: `Apply ${selector}`,
                description: "Apply the stashed changes to the working tree and keep the stash.",
                fields: [{ kind: "check", key: "index", label: "Reinstate the staged changes too" }],
                confirmLabel: "Apply",
                build: (v) => ({ type: "stashApply", selector, reinstateIndex: v.index === true }),
              }),
          },
          {
            id: "pop",
            label: "Pop stash…",
            icon: "PackageOpen",
            onPress: () =>
              setDialog({
                title: `Pop ${selector}`,
                description: "Apply the stashed changes, then remove the stash.",
                fields: [{ kind: "check", key: "index", label: "Reinstate the staged changes too" }],
                confirmLabel: "Pop",
                build: (v) => ({ type: "stashPop", selector, reinstateIndex: v.index === true }),
              }),
          },
          {
            id: "branch",
            label: "Create branch from stash…",
            icon: "GitBranchPlus",
            onPress: () =>
              setDialog({
                title: `Create branch from ${selector}`,
                description: "Check out a new branch at the stash's base commit and pop the stash onto it.",
                fields: [{ kind: "text", key: "name", label: "Branch name" }],
                confirmLabel: "Create branch",
                build: (v) => ({ type: "stashBranch", selector, name: String(v.name).trim() }),
              }),
          },
          {
            id: "drop",
            label: "Drop stash…",
            icon: "Trash2",
            danger: true,
            onPress: () =>
              setDialog({
                title: `Drop ${selector}`,
                description: "Delete this stash. Its changes are lost.",
                confirmLabel: "Drop",
                danger: true,
                build: () => ({ type: "stashDrop", selector }),
              }),
          },
          separator("s"),
          { id: "copy-name", label: "Copy stash name", icon: "Copy", onPress: () => copy(selector, "stash name") },
          { id: "copy-hash", label: "Copy stash hash", icon: "Copy", onPress: () => copy(hash, "hash") },
        ],
      };
    }
    if (hash === UNCOMMITTED) {
      return {
        title: "Uncommitted changes",
        items: [
          {
            id: "ai-review",
            label: "Review changes with AI",
            icon: "Sparkles",
            onPress: () =>
              ctx.askAi(
                "Review uncommitted changes",
                "Review these uncommitted changes for bugs, leftovers such as debug code, missing tests and security issues. List findings by severity with file and line, and say so plainly if you find nothing.",
                { kind: "changes" },
              ),
          },
          separator("ua"),
          {
            id: "stash",
            label: "Stash uncommitted changes…",
            icon: "Archive",
            onPress: () =>
              setDialog({
                title: "Stash uncommitted changes",
                fields: [
                  { kind: "text", key: "message", label: "Message", optional: true },
                  { kind: "check", key: "untracked", label: "Include untracked files", initial: true },
                ],
                confirmLabel: "Stash",
                build: (v) => ({ type: "stash", message: String(v.message), includeUntracked: v.untracked === true }),
              }),
          },
          {
            id: "reset",
            label: "Reset uncommitted changes…",
            icon: "Undo2",
            danger: true,
            onPress: () =>
              setDialog({
                title: "Reset uncommitted changes",
                description: "Reset the working tree to HEAD.",
                fields: [
                  {
                    kind: "select",
                    key: "mode",
                    label: "Mode",
                    initial: "mixed",
                    options: [
                      { value: "mixed", label: "Mixed: unstage changes, keep files" },
                      { value: "hard", label: "Hard: discard all changes to tracked files" },
                    ],
                  },
                ],
                confirmLabel: "Reset",
                danger: true,
                build: (v) => ({ type: "resetUncommitted", mode: v.mode === "hard" ? "hard" : "mixed" }),
              }),
          },
          {
            id: "clean",
            label: "Clean untracked files…",
            icon: "Eraser",
            danger: true,
            onPress: () =>
              setDialog({
                title: "Clean untracked files",
                description: "Delete every untracked file and directory (git clean -fd). This cannot be undone.",
                confirmLabel: "Clean",
                danger: true,
                build: () => ({ type: "clean" }),
              }),
          },
          ...(selected && selected !== UNCOMMITTED
            ? [
                separator("cmp"),
                {
                  id: "compare",
                  label: `Compare with ${shortHash(selected)}`,
                  icon: "GitCompare",
                  onPress: () => {
                    ctx.compare(selected, UNCOMMITTED);
                  },
                },
              ]
            : []),
        ],
      };
    }
    const items: MenuItem[] = [
      {
        id: "tag",
        label: "Add tag…",
        icon: "Tag",
        onPress: () =>
          setDialog({
            title: `Add tag to ${short}`,
            fields: [
              { kind: "text", key: "name", label: "Name" },
              { kind: "text", key: "message", label: "Message (creates an annotated tag)", optional: true },
            ],
            confirmLabel: "Add tag",
            build: (v) => ({ type: "addTag", name: String(v.name).trim(), hash, message: String(v.message) }),
          }),
      },
      {
        id: "branch",
        label: "Create branch…",
        icon: "GitBranchPlus",
        onPress: () =>
          setDialog({
            title: `Create branch at ${short}`,
            fields: [
              { kind: "text", key: "name", label: "Name" },
              { kind: "check", key: "checkout", label: "Check out", initial: true },
            ],
            confirmLabel: "Create branch",
            build: (v) => ({ type: "createBranch", name: String(v.name).trim(), hash, checkout: v.checkout === true }),
          }),
      },
      separator("a"),
      {
        id: "checkout",
        label: "Checkout…",
        icon: "LogIn",
        onPress: () =>
          setDialog({
            title: `Checkout ${short}`,
            description: "Check out this commit. HEAD becomes detached.",
            confirmLabel: "Checkout",
            build: () => ({ type: "checkoutCommit", hash }),
          }),
      },
      {
        id: "cherry",
        label: "Cherry pick…",
        icon: "Cherry",
        onPress: () =>
          setDialog({
            title: `Cherry pick ${short}`,
            description: `Apply "${commit?.subject ?? short}" on ${current ?? "HEAD"}.`,
            fields: [{ kind: "check", key: "noCommit", label: "No commit: stage the changes only" }],
            confirmLabel: "Cherry pick",
            build: (v) => ({ type: "cherryPick", hash, noCommit: v.noCommit === true }),
          }),
      },
      {
        id: "revert",
        label: "Revert…",
        icon: "Undo",
        onPress: () =>
          setDialog({
            title: `Revert ${short}`,
            description: `Create a commit that reverts "${commit?.subject ?? short}".`,
            confirmLabel: "Revert",
            build: () => ({ type: "revert", hash }),
          }),
      },
      separator("b"),
      {
        id: "merge",
        label: `Merge into ${current ?? "HEAD"}…`,
        icon: "GitMerge",
        onPress: () => setDialog(mergeSpec(hash, short)),
      },
      {
        id: "rebase",
        label: `Rebase ${current ?? "HEAD"} on this commit…`,
        icon: "GitPullRequestArrow",
        onPress: () =>
          setDialog({
            title: `Rebase ${current ?? "HEAD"} on ${short}`,
            confirmLabel: "Rebase",
            build: () => ({ type: "rebase", ref: hash }),
          }),
      },
      {
        id: "reset",
        label: `Reset ${current ?? "HEAD"} to this commit…`,
        icon: "RotateCcw",
        danger: true,
        onPress: () =>
          setDialog({
            title: `Reset ${current ?? "HEAD"} to ${short}`,
            fields: [
              {
                kind: "select",
                key: "mode",
                label: "Mode",
                initial: "mixed",
                options: [
                  { value: "soft", label: "Soft: keep all changes, staged" },
                  { value: "mixed", label: "Mixed: keep working tree, reset index" },
                  { value: "hard", label: "Hard: discard all changes" },
                ],
              },
            ],
            confirmLabel: "Reset",
            danger: true,
            build: (v) => ({ type: "reset", hash, mode: v.mode === "soft" ? "soft" : v.mode === "hard" ? "hard" : "mixed" }),
          }),
      },
    ];
    if (current && commit && commit.parents.length === 1) {
      items.push({
        id: "drop",
        label: "Drop commit…",
        icon: "Trash2",
        danger: true,
        onPress: () =>
          setDialog({
            title: `Drop ${short}`,
            description: `Remove "${commit.subject}" from ${current} by rebasing the commits after it (git rebase --onto ${short}^ ${short}). The working tree must be clean, and the commit must be on ${current}.`,
            confirmLabel: "Drop commit",
            danger: true,
            build: () => ({ type: "dropCommit", hash }),
          }),
      });
    }
    items.push(separator("c"));
    if (selected && selected !== hash) {
      items.push({
        id: "compare",
        label: `Compare with ${selected === UNCOMMITTED ? "uncommitted changes" : shortHash(selected)}`,
        icon: "GitCompare",
        onPress: () => {
          if (selected === UNCOMMITTED) {
            ctx.compare(hash, UNCOMMITTED);
          } else {
            // Show the change from the older commit to the newer one.
            const older = commits.findIndex((x) => x.hash === hash) > commits.findIndex((x) => x.hash === selected);
            ctx.compare(older ? hash : selected, older ? selected : hash);
          }
        },
      });
    }
    for (const [remote, url] of Object.entries(ctx.remoteUrls)) {
      const web = commitWebUrl(url, hash);
      if (!web) continue;
      items.push({ id: `web-${remote}`, label: `Open on ${web.host}`, icon: "ExternalLink", onPress: () => ctx.openUrl(web.url) });
      break;
    }
    const subject = commit?.subject ?? short;
    items.push(
      {
        id: "ai-explain",
        label: "Explain with AI",
        icon: "Sparkles",
        onPress: () =>
          ctx.askAi(
            `Explain ${short}`,
            `Explain commit ${short} ("${subject}"): what changed and why, how the parts fit together, and anything risky or surprising. Be concise, with short sections and bullet points.`,
            { kind: "commit", hash },
          ),
      },
      {
        id: "ai-review",
        label: "Review with AI",
        icon: "ScanSearch",
        onPress: () =>
          ctx.askAi(
            `Review ${short}`,
            `Review commit ${short} ("${subject}") for bugs, regressions, missing tests and security issues. List findings by severity with file and line, and say so plainly if you find nothing.`,
            { kind: "commit", hash },
          ),
      },
      separator("ag"),
      { id: "copy-patch", label: "Copy as patch", icon: "FileDiff", onPress: () => ctx.copyPatch(hash) },
      { id: "copy-hash", label: "Copy commit hash", icon: "Copy", onPress: () => copy(hash, "hash") },
      { id: "copy-subject", label: "Copy commit subject", icon: "Copy", onPress: () => copy(commit?.subject ?? "", "subject") },
    );
    return { title: `Commit ${short}`, subtitle: commit?.subject, items };
  };

  function mergeSpec(ref: string, label: string): ActionDialogSpec {
    return {
      title: `Merge ${label} into ${current ?? "HEAD"}`,
      fields: [
        { kind: "check", key: "noff", label: "Create a new commit even if fast-forward is possible", initial: true },
        { kind: "check", key: "squash", label: "Squash commits" },
      ],
      confirmLabel: "Merge",
      build: (v) => ({ type: "merge", ref, noFastForward: v.noff === true, squash: v.squash === true }),
    };
  }

  /** "Create pull request" for a branch on a GitHub, GitLab or Bitbucket remote. */
  const prItem = (remote: string, branch: string): MenuItem[] => {
    const url = ctx.remoteUrls[remote];
    const web = url ? repoWeb(url) : null;
    if (!web) return [];
    return [
      {
        id: "pr",
        label: web.host === "GitLab" ? "Create merge request" : "Create pull request",
        icon: "GitPullRequestCreate",
        onPress: () => ctx.openUrl(pullRequestUrl(web, branch)),
      },
    ];
  };

  const refMenu = (ref: Ref): Menu => {
    if (ref.kind === "tag") {
      return {
        title: `Tag ${ref.name}`,
        items: [
          { id: "details", label: "View details", icon: "Info", onPress: () => ctx.showTag(ref.name) },
          ...(remotes.length > 0
            ? [
                {
                  id: "push",
                  label: "Push tag…",
                  icon: "Upload",
                  onPress: () =>
                    setDialog({
                      title: `Push tag ${ref.name}`,
                      fields: [{ kind: "select", key: "remote", label: "Remote", options: remoteOptions, initial: defaultRemote }],
                      confirmLabel: "Push",
                      build: (v) => ({ type: "pushTag", name: ref.name, remote: String(v.remote) }),
                    }),
                },
              ]
            : []),
          {
            id: "delete",
            label: "Delete tag…",
            icon: "Trash2",
            danger: true,
            onPress: () =>
              setDialog({
                title: `Delete tag ${ref.name}`,
                description: "Delete this tag from the local repository.",
                confirmLabel: "Delete",
                danger: true,
                build: () => ({ type: "deleteTag", name: ref.name }),
              }),
          },
          separator("t"),
          { id: "copy", label: "Copy tag name", icon: "Copy", onPress: () => copy(ref.name, "tag name") },
        ],
      };
    }
    if (ref.kind === "remote") {
      const remote = ref.remote ?? "";
      const branch = ref.name.slice(remote.length + 1);
      return {
        title: `Remote branch ${ref.name}`,
        items: [
          { id: "fetch", label: `Fetch ${remote}`, icon: "CloudDownload", onPress: () => run({ type: "fetch", remote, prune: true }) },
          {
            id: "checkout",
            label: "Checkout…",
            icon: "LogIn",
            onPress: () =>
              setDialog({
                title: `Checkout ${ref.name}`,
                description: "Create a local branch that tracks this remote branch.",
                fields: [{ kind: "text", key: "name", label: "Local branch name", initial: branch }],
                confirmLabel: "Checkout",
                build: (v) => ({ type: "checkoutRemoteBranch", remoteRef: ref.name, localName: String(v.name).trim() }),
              }),
          },
          { id: "merge", label: `Merge into ${current ?? "HEAD"}…`, icon: "GitMerge", onPress: () => setDialog(mergeSpec(ref.name, ref.name)) },
          { id: "compare", label: `Compare with ${current ?? "HEAD"}`, icon: "GitCompare", onPress: () => ctx.compareWithCurrent(ref.name) },
          ...prItem(remote, branch),
          {
            id: "delete",
            label: "Delete remote branch…",
            icon: "Trash2",
            danger: true,
            onPress: () =>
              setDialog({
                title: `Delete ${ref.name}`,
                description: `Delete branch ${branch} on remote ${remote} (git push ${remote} --delete ${branch}).`,
                confirmLabel: "Delete",
                danger: true,
                build: () => ({ type: "deleteRemoteBranch", remote, name: branch }),
              }),
          },
          separator("r"),
          { id: "copy", label: "Copy branch name", icon: "Copy", onPress: () => copy(ref.name, "branch name") },
        ],
      };
    }
    const isCurrent = ref.name === current;
    const items: MenuItem[] = [];
    if (!isCurrent) {
      items.push({ id: "checkout", label: "Checkout", icon: "LogIn", onPress: () => run({ type: "checkoutBranch", name: ref.name }) });
    }
    items.push({
      id: "rename",
      label: "Rename…",
      icon: "Pencil",
      onPress: () =>
        setDialog({
          title: `Rename ${ref.name}`,
          fields: [{ kind: "text", key: "name", label: "New name", initial: ref.name }],
          confirmLabel: "Rename",
          build: (v) => ({ type: "renameBranch", name: ref.name, newName: String(v.name).trim() }),
        }),
    });
    if (!isCurrent) {
      items.push(
        {
          id: "delete",
          label: "Delete…",
          icon: "Trash2",
          danger: true,
          onPress: () =>
            setDialog({
              title: `Delete ${ref.name}`,
              fields: [{ kind: "check", key: "force", label: "Force delete, even if not merged" }],
              confirmLabel: "Delete",
              danger: true,
              build: (v) => ({ type: "deleteBranch", name: ref.name, force: v.force === true }),
            }),
        },
        separator("m"),
        { id: "merge", label: `Merge into ${current ?? "HEAD"}…`, icon: "GitMerge", onPress: () => setDialog(mergeSpec(ref.name, ref.name)) },
        {
          id: "rebase",
          label: `Rebase ${current ?? "HEAD"} on ${ref.name}…`,
          icon: "GitPullRequestArrow",
          onPress: () =>
            setDialog({
              title: `Rebase ${current ?? "HEAD"} on ${ref.name}`,
              confirmLabel: "Rebase",
              build: () => ({ type: "rebase", ref: ref.name }),
            }),
        },
      );
    }
    if (!isCurrent) {
      items.push(
        separator("x"),
        { id: "compare", label: `Compare with ${current ?? "HEAD"}`, icon: "GitCompare", onPress: () => ctx.compareWithCurrent(ref.name) },
        {
          id: "ai-summary",
          label: "Summarize with AI",
          icon: "Sparkles",
          onPress: () =>
            ctx.askAi(
              `Summarize ${ref.name}`,
              `Summarize what branch ${ref.name} changes compared to ${current ?? "HEAD"}: its purpose, the main changes, and anything that could conflict or break when merged. Be concise.`,
              { kind: "branch", ref: ref.name },
            ),
        },
      );
    }
    const upstreamRemote = remotes.includes("origin") ? "origin" : remotes[0];
    if (upstreamRemote) items.push(...prItem(upstreamRemote, ref.name));
    if (remotes.length > 0) {
      items.push(separator("p"), {
        id: "push",
        label: "Push…",
        icon: "Upload",
        onPress: () =>
          setDialog({
            title: `Push ${ref.name}`,
            fields: [
              { kind: "select", key: "remote", label: "Remote", options: remoteOptions, initial: defaultRemote },
              { kind: "check", key: "upstream", label: "Set upstream", initial: true },
              { kind: "check", key: "force", label: "Force push (with lease)" },
            ],
            confirmLabel: "Push",
            build: (v) => ({
              type: "pushBranch",
              name: ref.name,
              remote: String(v.remote),
              setUpstream: v.upstream === true,
              force: v.force === true,
            }),
          }),
      });
      if (isCurrent) {
        items.push({
          id: "pull",
          label: "Pull…",
          icon: "Download",
          onPress: () =>
            setDialog({
              title: `Pull into ${ref.name}`,
              fields: [{ kind: "check", key: "noff", label: "Create a merge commit even if fast-forward is possible" }],
              confirmLabel: "Pull",
              build: (v) => ({ type: "pull", noFastForward: v.noff === true }),
            }),
        });
      }
    }
    items.push(separator("c"), { id: "copy", label: "Copy branch name", icon: "Copy", onPress: () => copy(ref.name, "branch name") });
    return { title: `Branch ${ref.name}`, items };
  };

  return { commitMenu, refMenu };
}
