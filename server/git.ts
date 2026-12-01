import { execFile } from "node:child_process";
import { readFile, stat } from "node:fs/promises";
import { isAbsolute, relative, resolve } from "node:path";
import type { RpcInput } from "@getpaseo/plugin";
import {
  UNCOMMITTED,
  type actionRpc,
  type Commit,
  type detailsRpc,
  type aiContextRpc,
  type fileAtRpc,
  type mergeBaseRpc,
  type patchRpc,
  type statusRpc,
  type StatusFile,
  type tagDetailsRpc,
  type DetailsOutput,
  type diffRpc,
  type FileChange,
  type GitAction,
  type logRpc,
  type LogOutput,
  type Ref,
} from "../shared/contracts";

const EMPTY_TREE = "4b825dc642cb6eb9a060e54bf8d69288fbee4904";
const MAX_DIFF_BYTES = 2 * 1024 * 1024;
const FS = "\x1f";
const RS = "\x1e";

class GitError extends Error {}

interface RunOptions {
  /** Exit codes treated as success. */
  okCodes?: number[];
  timeout?: number;
  maxBuffer?: number;
}

function git(cwd: string, args: string[], options: RunOptions = {}): Promise<string> {
  const okCodes = options.okCodes ?? [0];
  return new Promise((resolve, reject) => {
    execFile(
      "git",
      args,
      {
        cwd,
        encoding: "utf8",
        maxBuffer: options.maxBuffer ?? 64 * 1024 * 1024,
        timeout: options.timeout ?? 60_000,
        // Never block on a credential or editor prompt: the daemon has no terminal.
        env: { ...process.env, GIT_TERMINAL_PROMPT: "0", GIT_EDITOR: "true", GIT_PAGER: "cat" },
        windowsHide: true,
      },
      (error, stdout, stderr) => {
        if (!error) return resolve(stdout);
        const code = typeof error.code === "number" ? error.code : null;
        if (code !== null && okCodes.includes(code)) return resolve(stdout);
        const detail = (stderr || stdout || error.message).trim();
        reject(new GitError(detail || `git ${args[0]} failed`));
      },
    );
  });
}

// Refuse values git could read as an option; every user-supplied name passes through here.
function arg(value: string, what: string): string {
  if (!value || value.startsWith("-") || /[\0\n\r]/.test(value)) {
    throw new GitError(`Invalid ${what}: ${JSON.stringify(value)}`);
  }
  return value;
}

function hash(value: string): string {
  if (!/^[0-9a-f]{4,64}$/i.test(value)) throw new GitError(`Invalid commit: ${value}`);
  return value;
}

async function repoRoot(cwd: string): Promise<string> {
  try {
    return (await git(cwd, ["rev-parse", "--show-toplevel"])).trim();
  } catch {
    throw new GitError(`Not a Git repository: ${cwd}`);
  }
}

export async function loadLog(input: RpcInput<typeof logRpc>): Promise<LogOutput> {
  const root = await repoRoot(input.cwd);
  const [headOut, branchOut, refsOut, remotesOut, statusOut] = await Promise.all([
    git(root, ["rev-parse", "-q", "--verify", "HEAD"], { okCodes: [0, 1] }),
    git(root, ["symbolic-ref", "--short", "-q", "HEAD"], { okCodes: [0, 1] }),
    git(root, [
      "for-each-ref",
      "--format=%(objectname)%1f%(*objectname)%1f%(refname)",
      "refs/heads",
      "refs/remotes",
      "refs/tags",
    ]),
    git(root, ["remote", "-v"]),
    git(root, ["status", "--porcelain", "-uall"]),
  ]);
  const head = headOut.trim() || null;
  const currentBranch = branchOut.trim() || null;
  const remoteUrls: Record<string, string> = {};
  for (const line of remotesOut.split("\n")) {
    const m = /^(\S+)\s+(\S+)\s+\(fetch\)$/.exec(line);
    if (m) remoteUrls[m[1]!] = m[2]!;
  }
  const remotes = Object.keys(remoteUrls);

  const refs: Ref[] = [];
  const localBranches: string[] = [];
  const remoteBranches: string[] = [];
  for (const line of refsOut.split("\n")) {
    if (!line) continue;
    const [object, peeled, full] = line.split(FS) as [string, string, string];
    const target = peeled || object;
    if (full.startsWith("refs/heads/")) {
      const name = full.slice("refs/heads/".length);
      localBranches.push(name);
      refs.push({ kind: "head", name, hash: target });
    } else if (full.startsWith("refs/remotes/")) {
      const name = full.slice("refs/remotes/".length);
      if (name.endsWith("/HEAD")) continue;
      const remote = remotes.find((r) => name.startsWith(`${r}/`)) ?? name.split("/")[0]!;
      remoteBranches.push(name);
      refs.push({ kind: "remote", name, hash: target, remote });
    } else if (full.startsWith("refs/tags/")) {
      refs.push({ kind: "tag", name: full.slice("refs/tags/".length), hash: target });
    }
  }

  const revisions: string[] = [];
  if (input.branches.length > 0) {
    const known = new Set([...localBranches, ...remoteBranches]);
    for (const branch of input.branches) {
      if (!known.has(branch)) continue;
      revisions.push(localBranches.includes(branch) ? `refs/heads/${branch}` : `refs/remotes/${branch}`);
    }
  } else {
    revisions.push("--branches", "--tags");
    if (input.showRemotes) revisions.push("--remotes");
    if (head) revisions.push("HEAD");
  }

  let commits: Commit[] = [];
  let hasMore = false;
  if (head && revisions.length > 0) {
    const out = await git(root, [
      "-c",
      "log.showSignature=false",
      "log",
      input.order === "topo" ? "--topo-order" : input.order === "author-date" ? "--author-date-order" : "--date-order",
      ...(input.firstParent ? ["--first-parent"] : []),
      // Case-insensitive literal matching for both limits.
      ...(input.author || input.grep ? ["-i", "--fixed-strings"] : []),
      ...(input.author ? [`--author=${input.author}`] : []),
      ...(input.grep ? [`--grep=${input.grep}`] : []),
      `--max-count=${input.maxCount + 1}`,
      `--format=%H${FS}%P${FS}%an${FS}%ae${FS}%at${FS}%s${RS}`,
      ...revisions,
      "--",
      ...(input.path ? [arg(input.path, "path")] : []),
    ]);
    commits = out
      .split(RS)
      .map((record) => record.replace(/^\n/, ""))
      .filter(Boolean)
      .map((record) => {
        const [h, parents, author, email, date, subject] = record.split(FS) as string[];
        return {
          hash: h!,
          parents: parents ? parents.split(" ") : [],
          author: author ?? "",
          email: email ?? "",
          date: Number(date) || 0,
          subject: subject ?? "",
        };
      });
    if (commits.length > input.maxCount) {
      hasMore = true;
      commits = commits.slice(0, input.maxCount);
    }
    if (input.showStashes !== false && input.branches.length === 0 && !input.path && !input.author && !input.grep) {
      commits = insertStashes(commits, await loadStashes(root));
    }
  }

  let tracking: LogOutput["tracking"] = null;
  if (currentBranch) {
    const upstream = (
      await git(root, ["rev-parse", "--abbrev-ref", "--symbolic-full-name", "@{upstream}"], { okCodes: [0, 128] })
    ).trim();
    if (upstream && !upstream.includes(" ")) {
      const counts = (await git(root, ["rev-list", "--left-right", "--count", "HEAD...@{upstream}"], { okCodes: [0, 128] })).trim();
      const [ahead, behind] = counts.split(/\s+/).map(Number);
      if (Number.isFinite(ahead) && Number.isFinite(behind)) tracking = { upstream, ahead: ahead!, behind: behind! };
    }
  }

  const visible = input.showRemotes ? refs : refs.filter((r) => r.kind !== "remote");
  return {
    root,
    head,
    currentBranch,
    commits,
    refs: visible,
    remotes,
    remoteUrls,
    localBranches,
    remoteBranches,
    hasMore,
    uncommitted: statusOut.split("\n").filter(Boolean).length,
    tracking,
  };
}

function parseChanges(nameStatus: string, numstat: string): FileChange[] {
  const files: FileChange[] = [];
  const parts = nameStatus.split("\0");
  for (let i = 0; i < parts.length; ) {
    const status = parts[i++];
    if (!status) continue;
    const letter = status[0]!;
    if (letter === "R" || letter === "C") {
      const oldPath = parts[i++]!;
      const path = parts[i++]!;
      files.push({ path, oldPath, status: letter, additions: null, deletions: null });
    } else {
      files.push({ path: parts[i++]!, status: letter, additions: null, deletions: null });
    }
  }
  const byPath = new Map(files.map((f) => [f.path, f]));
  const stats = numstat.split("\0");
  for (let i = 0; i < stats.length; ) {
    const entry = stats[i++];
    if (!entry) continue;
    const [add, del, path] = entry.split("\t") as [string, string, string];
    // With -z, a rename has an empty path field followed by the old and new paths.
    let target = path;
    if (path === "") {
      i++;
      target = stats[i++]!;
    }
    const file = byPath.get(target);
    if (file) {
      file.additions = add === "-" ? null : Number(add);
      file.deletions = del === "-" ? null : Number(del);
    }
  }
  return files;
}

export async function loadDetails(input: RpcInput<typeof detailsRpc>): Promise<DetailsOutput> {
  const root = await repoRoot(input.cwd);
  if (input.hash === UNCOMMITTED) {
    const head = (await git(root, ["rev-parse", "-q", "--verify", "HEAD"], { okCodes: [0, 1] })).trim();
    const from = input.compareTo ? hash(input.compareTo) : head || null;
    const base = from ?? EMPTY_TREE;
    const [nameStatus, numstat, untracked] = await Promise.all([
      git(root, ["diff", "--name-status", "-M", "-z", base, "--"]),
      git(root, ["diff", "--numstat", "-M", "-z", base, "--"]),
      git(root, ["ls-files", "--others", "--exclude-standard", "-z"]),
    ]);
    const files = parseChanges(nameStatus, numstat);
    for (const path of untracked.split("\0").filter(Boolean)) {
      files.push({ path, status: "U", additions: null, deletions: null });
    }
    return { commit: null, from, to: UNCOMMITTED, files };
  }

  const target = hash(input.hash);
  const out = await git(root, [
    "show",
    "-s",
    `--format=%H${FS}%P${FS}%an${FS}%ae${FS}%at${FS}%cn${FS}%ce${FS}%ct${FS}%B`,
    target,
    "--",
  ]);
  const [h, parents, author, email, at, cn, ce, ct, ...body] = out.split(FS) as string[];
  const parentList = parents ? parents.split(" ").filter(Boolean) : [];
  const from = input.compareTo ? hash(input.compareTo) : (parentList[0] ?? null);
  const base = from ?? EMPTY_TREE;
  const [nameStatus, numstat] = await Promise.all([
    git(root, ["diff", "--name-status", "-M", "-z", base, target, "--"]),
    git(root, ["diff", "--numstat", "-M", "-z", base, target, "--"]),
  ]);
  return {
    commit: {
      hash: h!,
      parents: parentList,
      author: author ?? "",
      email: email ?? "",
      authorDate: Number(at) || 0,
      committer: cn ?? "",
      committerEmail: ce ?? "",
      commitDate: Number(ct) || 0,
      body: body.join(FS).trimEnd(),
    },
    from,
    to: target,
    files: parseChanges(nameStatus, numstat),
  };
}

async function loadStashes(root: string): Promise<Commit[]> {
  const out = await git(root, ["stash", "list", `--format=%H${FS}%P${FS}%gd${FS}%an${FS}%ae${FS}%at${FS}%s`], {
    okCodes: [0, 1],
  });
  return out
    .split("\n")
    .filter(Boolean)
    .map((line) => {
      const [h, parents, selector, author, email, date, subject] = line.split(FS) as string[];
      // Only the base commit: the index and untracked parents are stash internals.
      return {
        hash: h!,
        parents: parents ? [parents.split(" ")[0]!] : [],
        author: author ?? "",
        email: email ?? "",
        date: Number(date) || 0,
        subject: subject ?? "",
        stash: selector,
      };
    });
}

/** Places each stash by date, but always above its base commit so the graph flows downward. */
export function insertStashes(commits: Commit[], stashes: Commit[]): Commit[] {
  const out = [...commits];
  for (const st of stashes) {
    const base = out.findIndex((c) => c.hash === st.parents[0]);
    if (base === -1) continue;
    let at = out.findIndex((c) => !c.stash && c.date <= st.date);
    if (at === -1 || at > base) at = base;
    out.splice(at, 0, st);
  }
  return out;
}

export async function loadTagDetails(input: RpcInput<typeof tagDetailsRpc>) {
  const root = await repoRoot(input.cwd);
  const name = arg(input.name, "tag");
  const out = await git(root, [
    "for-each-ref",
    `--format=%(objecttype)${FS}%(objectname)${FS}%(*objectname)${FS}%(taggername)${FS}%(taggeremail)${FS}%(taggerdate:unix)${FS}%(contents)`,
    `refs/tags/${name}`,
  ]);
  if (!out.trim()) throw new GitError(`Tag not found: ${name}`);
  const [type, object, peeled, tagger, email, date, ...message] = out.split(FS) as string[];
  return {
    name,
    hash: peeled || object || "",
    annotated: type === "tag",
    tagger: tagger ?? "",
    email: (email ?? "").replace(/^<|>$/g, ""),
    date: Number(date) || 0,
    message: message.join(FS).trimEnd(),
  };
}

const MAX_FILE_BYTES = 2 * 1024 * 1024;

export async function loadFileAt(input: RpcInput<typeof fileAtRpc>) {
  const root = await repoRoot(input.cwd);
  const path = arg(input.path, "path");
  let bytes: Buffer;
  if (input.hash === UNCOMMITTED) {
    const full = resolve(root, path);
    // Only files inside the repository.
    const rel = relative(root, full);
    if (!rel || rel.startsWith("..") || isAbsolute(rel)) throw new GitError(`Invalid path: ${path}`);
    if ((await stat(full)).size > 64 * 1024 * 1024) throw new GitError("File is too large to show");
    bytes = await readFile(full);
  } else {
    bytes = await new Promise<Buffer>((done, fail) =>
      execFile(
        "git",
        ["show", `${hash(input.hash)}:${path}`],
        { cwd: root, encoding: "buffer", maxBuffer: 64 * 1024 * 1024, windowsHide: true },
        (error, stdout, stderr) =>
          error ? fail(new GitError(stderr.toString().trim() || error.message)) : done(stdout),
      ),
    );
  }
  const binary = bytes.subarray(0, 8000).includes(0);
  const truncated = bytes.length > MAX_FILE_BYTES;
  return { text: binary ? "" : bytes.subarray(0, MAX_FILE_BYTES).toString("utf8"), binary, truncated };
}

export async function loadStatus(input: RpcInput<typeof statusRpc>) {
  const root = await repoRoot(input.cwd);
  const [out, message] = await Promise.all([
    git(root, ["-c", "core.quotePath=false", "status", "--porcelain=v1", "-z", "-uall"]),
    git(root, ["log", "-1", "--format=%B"], { okCodes: [0, 128] }),
  ]);
  const files: StatusFile[] = [];
  const parts = out.split("\0");
  for (let i = 0; i < parts.length; i++) {
    const entry = parts[i]!;
    if (entry.length < 4) continue;
    const staged = entry[0]!;
    const unstaged = entry[1]!;
    const path = entry.slice(3);
    // With -z, a rename or copy is followed by its source path.
    const oldPath = staged === "R" || staged === "C" ? parts[++i] : undefined;
    files.push({ path, oldPath, staged: staged === "?" ? " " : staged, unstaged: unstaged === "?" ? "?" : unstaged });
  }
  return { files, headMessage: message.trimEnd() };
}

export async function loadPatch(input: RpcInput<typeof patchRpc>) {
  const root = await repoRoot(input.cwd);
  return { patch: await git(root, ["format-patch", "-1", "--stdout", hash(input.hash)]) };
}

export async function loadMergeBase(input: RpcInput<typeof mergeBaseRpc>) {
  const root = await repoRoot(input.cwd);
  const tip = (await git(root, ["rev-parse", "--verify", `${arg(input.b, "ref")}^{commit}`])).trim();
  const base = (await git(root, ["merge-base", arg(input.a, "ref"), tip])).trim();
  return { base, tip };
}

const MAX_CONTEXT = 60_000;

function section(title: string, body: string): string {
  return `### ${title}\n\n\`\`\`\n${body.trim() || "(empty)"}\n\`\`\`\n`;
}

export async function loadAiContext(input: RpcInput<typeof aiContextRpc>) {
  const root = await repoRoot(input.cwd);
  const parts: string[] = [];
  let staged = false;
  let empty = false;
  if (input.kind === "commit") {
    parts.push(
      section(
        "git show",
        await git(root, ["-c", "core.quotePath=false", "show", "--stat", "--patch", "--diff-merges=first-parent", "--format=fuller", hash(input.hash), "--"]),
      ),
    );
  } else if (input.kind === "changes") {
    const [stagedDiff, style] = await Promise.all([
      git(root, ["-c", "core.quotePath=false", "diff", "--staged", "--stat", "--patch"]),
      git(root, ["log", "-12", "--format=%s"], { okCodes: [0, 128] }),
    ]);
    staged = stagedDiff.trim() !== "";
    const diff = staged
      ? stagedDiff
      : await git(root, ["-c", "core.quotePath=false", "diff", "HEAD", "--stat", "--patch"], { okCodes: [0, 128] });
    const untracked = staged ? "" : await git(root, ["ls-files", "--others", "--exclude-standard"]);
    empty = diff.trim() === "" && untracked.trim() === "";
    parts.push(section("Recent commit subjects (match their style)", style));
    parts.push(section(staged ? "Staged changes (git diff --staged)" : "Uncommitted changes (git diff HEAD)", diff));
    if (untracked.trim()) parts.push(section("New untracked files", untracked));
  } else {
    const ref = arg(input.ref, "ref");
    const [log, diff] = await Promise.all([
      git(root, ["log", "--oneline", "--no-decorate", `HEAD..${ref}`, "--"]),
      git(root, ["-c", "core.quotePath=false", "diff", "--stat", "--patch", `HEAD...${ref}`, "--"]),
    ]);
    empty = log.trim() === "";
    parts.push(section(`Commits on ${ref} that HEAD lacks`, log));
    parts.push(section(`Changes on ${ref} since it forked from HEAD`, diff));
  }
  const text = parts.join("\n");
  const truncated = text.length > MAX_CONTEXT;
  return { text: truncated ? `${text.slice(0, MAX_CONTEXT)}\n… (truncated)` : text, truncated, staged, empty };
}

export async function loadDiff(input: RpcInput<typeof diffRpc>) {
  const root = await repoRoot(input.cwd);
  const paths = [arg(input.path, "path")];
  if (input.oldPath && input.oldPath !== input.path) paths.unshift(arg(input.oldPath, "path"));
  let args: string[];
  if (input.untracked) {
    args = ["diff", "--no-index", "--", "/dev/null", paths[0]!];
  } else {
    const from = input.from ? hash(input.from) : EMPTY_TREE;
    const options = ["-M"];
    if (input.ignoreWhitespace) options.push("-w");
    if (input.context === null) options.push("--unified=100000");
    else if (input.context !== undefined) options.push(`--unified=${input.context}`);
    args = input.to === UNCOMMITTED
      ? ["diff", ...options, from, "--", ...paths]
      : ["diff", ...options, from, hash(input.to), "--", ...paths];
  }
  // `diff --no-index` exits 1 when the files differ.
  const diff = await git(root, ["-c", "core.quotePath=false", ...args], {
    okCodes: [0, 1],
    maxBuffer: 128 * 1024 * 1024,
  });
  const truncated = diff.length > MAX_DIFF_BYTES;
  return { diff: truncated ? diff.slice(0, MAX_DIFF_BYTES) : diff, truncated };
}

function actionArgs(action: GitAction): { args: string[]; timeout?: number }[] {
  switch (action.type) {
    case "checkoutBranch":
      return [{ args: ["checkout", arg(action.name, "branch")] }];
    case "checkoutRemoteBranch":
      return [
        { args: ["checkout", "-b", arg(action.localName, "branch"), "--track", arg(action.remoteRef, "branch")] },
      ];
    case "checkoutCommit":
      return [{ args: ["checkout", "--detach", hash(action.hash)] }];
    case "createBranch":
      return [
        action.checkout
          ? { args: ["checkout", "-b", arg(action.name, "branch"), hash(action.hash)] }
          : { args: ["branch", arg(action.name, "branch"), hash(action.hash)] },
      ];
    case "deleteBranch":
      return [{ args: ["branch", action.force ? "-D" : "-d", arg(action.name, "branch")] }];
    case "renameBranch":
      return [{ args: ["branch", "-m", arg(action.name, "branch"), arg(action.newName, "branch")] }];
    case "deleteRemoteBranch":
      return [
        { args: ["push", arg(action.remote, "remote"), "--delete", arg(action.name, "branch")], timeout: 120_000 },
      ];
    case "merge": {
      const args = ["merge"];
      if (action.squash) args.push("--squash");
      else if (action.noFastForward) args.push("--no-ff");
      args.push("--no-edit", arg(action.ref, "ref"));
      return [{ args }];
    }
    case "rebase":
      return [{ args: ["rebase", arg(action.ref, "ref")] }];
    case "cherryPick":
      return [{ args: ["cherry-pick", ...(action.noCommit ? ["--no-commit"] : []), hash(action.hash)] }];
    case "revert":
      return [{ args: ["revert", "--no-edit", hash(action.hash)] }];
    case "reset":
      return [{ args: ["reset", `--${action.mode}`, hash(action.hash)] }];
    case "addTag":
      return [
        action.message.trim()
          ? { args: ["tag", "-a", arg(action.name, "tag"), "-m", action.message, hash(action.hash)] }
          : { args: ["tag", arg(action.name, "tag"), hash(action.hash)] },
      ];
    case "deleteTag":
      return [{ args: ["tag", "-d", arg(action.name, "tag")] }];
    case "pushTag":
      return [
        { args: ["push", arg(action.remote, "remote"), `refs/tags/${arg(action.name, "tag")}`], timeout: 120_000 },
      ];
    case "pushBranch": {
      const args = ["push"];
      if (action.setUpstream) args.push("--set-upstream");
      if (action.force) args.push("--force-with-lease");
      args.push(arg(action.remote, "remote"), arg(action.name, "branch"));
      return [{ args, timeout: 120_000 }];
    }
    case "pull":
      return [{ args: ["pull", ...(action.noFastForward ? ["--no-ff"] : []), "--no-edit"], timeout: 120_000 }];
    case "fetch":
      return [
        {
          args: ["fetch", ...(action.remote ? [arg(action.remote, "remote")] : ["--all"]), ...(action.prune ? ["--prune"] : [])],
          timeout: 120_000,
        },
      ];
    case "stash": {
      const args = ["stash", "push"];
      if (action.includeUntracked) args.push("--include-untracked");
      if (action.message.trim()) args.push("-m", action.message);
      return [{ args }];
    }
    case "resetUncommitted":
      return [{ args: ["reset", `--${action.mode}`, "HEAD"] }];
    case "clean":
      return [{ args: ["clean", "-fd"] }];
    case "stashApply":
    case "stashPop":
      return [
        {
          args: ["stash", action.type === "stashPop" ? "pop" : "apply", ...(action.reinstateIndex ? ["--index"] : []), action.selector],
        },
      ];
    case "stashDrop":
      return [{ args: ["stash", "drop", action.selector] }];
    case "stashBranch":
      return [{ args: ["stash", "branch", arg(action.name, "branch"), action.selector] }];
    case "dropCommit":
      // Rewrites the current branch without this commit, as Git Graph's "Drop" does.
      return [{ args: ["rebase", "--onto", `${hash(action.hash)}^`, hash(action.hash)] }];
    case "addRemote":
      return [
        { args: ["remote", "add", arg(action.name, "remote"), arg(action.url, "URL")] },
        ...(action.fetch ? [{ args: ["fetch", action.name, "--prune"], timeout: 120_000 }] : []),
      ];
    case "removeRemote":
      return [{ args: ["remote", "remove", arg(action.name, "remote")] }];
    case "pruneRemote":
      return [{ args: ["remote", "prune", arg(action.name, "remote")], timeout: 120_000 }];
    case "stageFiles":
      return [{ args: ["add", "--", ...action.paths.map((p) => arg(p, "path"))] }];
    case "unstageFiles":
      return [{ args: ["restore", "--staged", "--", ...action.paths.map((p) => arg(p, "path"))] }];
    case "discardFiles":
      return [
        ...(action.paths.length > 0
          ? [{ args: ["restore", "--staged", "--worktree", "--source=HEAD", "--", ...action.paths.map((p) => arg(p, "path"))] }]
          : []),
        ...(action.untracked.length > 0 ? [{ args: ["clean", "-f", "--", ...action.untracked.map((p) => arg(p, "path"))] }] : []),
      ];
    case "commit":
      return [{ args: ["commit", ...(action.amend ? ["--amend"] : []), "-m", action.message] }];
    case "restoreFile":
      return [{ args: ["checkout", hash(action.hash), "--", arg(action.path, "path")] }];
  }
}

export async function runAction(input: RpcInput<typeof actionRpc>) {
  try {
    const root = await repoRoot(input.cwd);
    const output: string[] = [];
    // Merge commits need a mainline for cherry-pick and revert.
    const steps = actionArgs(input.action);
    if (input.action.type === "cherryPick" || input.action.type === "revert") {
      const parents = (await git(root, ["rev-list", "--parents", "-n", "1", hash(input.action.hash)]))
        .trim()
        .split(" ");
      if (parents.length > 2) steps[0]!.args.splice(1, 0, "-m", "1");
    }
    for (const step of steps) {
      output.push((await git(root, step.args, { timeout: step.timeout })).trim());
    }
    return { ok: true, message: output.filter(Boolean).join("\n") };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`[git-graph-modern] ${input.action.type} failed: ${message}`);
    return { ok: false, message };
  }
}
