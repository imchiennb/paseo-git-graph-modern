# Git Graph for Paseo

A [Paseo](https://paseo.sh) plugin that brings a full Git history browser into your workspaces: a colored
commit graph, branch, tag and stash actions, side-by-side diffs with word-level highlighting, a staging
area with a commit form, and AI explanations, reviews and commit messages that run on your own Paseo
agents without leaving the graph.

It is inspired by [Git Graph for VS Code](https://marketplace.visualstudio.com/items?itemName=mhutchie.git-graph)
by mhutchie, rebuilt from scratch for Paseo's plugin runtime. It is not affiliated with that project.

- Runs on desktop, in the browser, and on iOS and Android (React Native, no DOM in shared UI).
- Follows the active Paseo theme, light and dark.
- All Git work happens on the daemon host through the `git` command line.

---

## Contents

- [Features](#features)
- [Requirements](#requirements)
- [Installation](#installation)
- [Opening Git Graph](#opening-git-graph)
- [Using the graph](#using-the-graph)
- [Commit details and diffs](#commit-details-and-diffs)
- [Committing from the panel](#committing-from-the-panel)
- [Actions reference](#actions-reference)
- [AI features](#ai-features)
- [Keyboard shortcuts](#keyboard-shortcuts)
- [Settings and persisted state](#settings-and-persisted-state)
- [How it works](#how-it-works)
- [Security notes](#security-notes)
- [Project structure](#project-structure)
- [Development](#development)
- [Known limitations](#known-limitations)
- [Credits](#credits)

---

## Features

**History**

- Lane-based commit graph with smooth curves, one color per branch, merge nodes, HEAD ring, stash nodes,
  and a dashed node for uncommitted changes.
- Two-line commit rows: subject with branch, remote and tag labels, then author avatar, author, relative
  date (hover for the exact time), a merge badge and the short hash (click to copy).
- Day dividers ("Today", "Yesterday", "Mon, Nov 23") with the lanes drawn straight through them.
- Repository status header: current branch, upstream with ahead and behind counts, uncommitted change
  count, and one-click **Pull N** / **Push N** when you are behind or ahead.
- Branch filter (one or more local or remote branches), remote branches on or off, stashes on or off,
  commit ordering (commit date, author date, topological), and "only follow first parent".
- Find bar that highlights matches in the loaded commits (message, author, hash prefix, ref name) and
  steps through them.
- Server-side filters shown as removable chips: one file's history, one author's commits, or commits
  whose message contains a phrase anywhere in the history.
- Load more commits on demand (300 at a time) and automatic refresh every 10 seconds and after every
  operation.

**Details and diffs**

- Commit summary: subject and body with `#123` links to GitHub or GitLab issues, author, committer,
  dates, copyable hash, clickable parents, file count and line totals.
- Changed files as a list or a folder tree, with status icons, `+`/`−` counts and a GitHub-style
  diffstat bar.
- **Side-by-side** or **unified** diffs, per-side line numbers, colored change bars, empty-side fillers,
  and word-level highlights of what changed inside a line.
- Hide whitespace changes, show the whole file, step to the previous or next file, view the file at that
  revision, restore the file to that revision, and show the file's history.
- Mark files as viewed to track a review, with an "x/y viewed" progress bar.
- Compare any two commits, a commit with the working tree, or a branch with the current branch from
  their merge base.
- Maximize the details to the whole panel.

**Working tree**

- Staging area: stage, unstage and discard each file, or all at once.
- Commit form with an **Amend last commit** switch that pre-fills the previous message.
- AI commit message suggestions that fill the message box.

**Actions** on commits, branches, remote branches, tags, stashes and the working tree. See the
[actions reference](#actions-reference).

**AI** (uses the agents and providers you already have in Paseo):

- Explain or review a commit, summarize a branch, review uncommitted changes.
- Suggest a commit message from the staged changes.
- Answers appear in an AI panel beside the graph; nothing opens a new chat unless you ask.
- Choose the model for explanations and reviews, and a separate one for commit messages.

**Platform**

- Right-click any commit, stash or label on desktop to open its menu at the pointer; long press on
  phones.
- Compact layout for phones and narrow windows, with labels on their own line and a pull-to-refresh
  list.
- Keyboard shortcuts on desktop.

Screenshots in this README use a small demo repository ("Lumen Notes"); no real project data is shown.
The plugin follows the active Paseo theme, and switches to a compact layout with pull-to-refresh on
phones and narrow windows.

![Commit graph in the light theme](docs/screenshots/graph-light.png)

![Commit graph in the compact phone layout](docs/screenshots/compact.png)

---

## Requirements

| Requirement | Version                                                                                   |
| ----------- | ----------------------------------------------------------------------------------------- |
| Paseo       | 0.18.2 or later, on both the daemon and the app                                           |
| Git         | Installed on the daemon host and on its `PATH`. Git 2.31 or later for merge-commit AI context (`--diff-merges`). |
| Plugins     | **Settings → Plugins → Enable plugins** turned on for the daemon                          |
| Node.js     | Only for development: Node 22 or later to run the tests                                   |

AI features need at least one coding agent provider configured in Paseo, and a host that supports
background agents.

---

## Installation

Plugins are trusted, unsandboxed code: the server part runs Git commands with the daemon user's access,
and the client part runs inside the Paseo app. Read the source before installing.

### From Git

```bash
paseo plugin add git:imchiennb/paseo-git-graph-modern
```

Or paste `git:imchiennb/paseo-git-graph-modern` into **Settings → Plugins → Plugin source** and select
**Install plugin**.

### From a local folder

```bash
git clone https://github.com/imchiennb/paseo-git-graph-modern.git
cd paseo-git-graph-modern
npm install          # development dependencies for typechecking and tests only
paseo plugin install "$(pwd)"
paseo plugin ls      # git-graph-modern should be "running"
```

Paseo provides React, React Native, TanStack Query, Zod and the plugin SDK at runtime; the plugin has no
runtime dependencies.

---

## Opening Git Graph

| Where                         | How                                                                                                   |
| ----------------------------- | ----------------------------------------------------------------------------------------------------- |
| Workspace tab                 | Open a workspace, select **+** in the tab bar, then **Git Graph**. Shows the workspace's repository.   |
| Sidebar                       | Select **Git Graph** in the left sidebar. Opens a full screen with a repository picker listing every Git project on the host. |
| Command Center (Ctrl+K / ⌘K)  | **Git Graph: View Git Graph (git log)** opens the tab for the current workspace; **Git Graph: Open for any repository** opens the sidebar screen. |

The workspace tab remembers its view options (branch filter, remotes, ordering, diff mode, file tree,
whitespace) across reloads.

The full-screen sidebar screen works for every Git project on the host; the picker filters as you type
and shows whether a workspace is the main checkout or a worktree.

![Choose repository dialog listing Git projects on the host](docs/screenshots/picker.png)

---

## Using the graph

The graph opens on the current branch, with one lane color per branch, merge curves, stash nodes and a
dashed node for uncommitted changes. Branch, remote and tag labels sit next to the commit they point at,
and day dividers group the history.

![Commit graph with merge lanes, tags, a stash and uncommitted changes](docs/screenshots/graph.png)

### Header

- **Branch status**: the current branch (or the detached commit), its upstream with `↑ahead ↓behind`,
  and an "N changes" chip that opens the staging area.
- **Pull N** and **Push N** appear only when the branch is behind or ahead of its upstream.
- **Fetch** fetches from all remotes with `--prune`. **Refresh** reloads everything.
- **AI** shows how many AI answers are running or ready and toggles the AI panel.

### Filter bar

- **Branch filter**: all branches, or any combination of local and remote branches.
- **Remotes**: show or hide remote branches and their labels.
- **Find**: highlights matching commits among the loaded ones. Press Enter or the arrows to step
  through matches. The **search whole history** button turns the phrase into a server-side message
  filter.
- **Scroll to HEAD** and **View options** (ordering, stashes, first parent, remotes, AI models).

![Find bar highlighting matching commits](docs/screenshots/find.png)

![View options menu with ordering, filters and AI models](docs/screenshots/view-options.png)

### Filters

Active filters appear as chips under the filter bar with the number of matching commits:

| Filter  | How to set it                                         | Git option                          |
| ------- | ----------------------------------------------------- | ----------------------------------- |
| File    | **History** button in the diff toolbar                | `git log -- <path>`                 |
| Author  | Click an author's name in a commit row               | `--author` (case-insensitive, literal) |
| Message | **Search whole history** in the find bar             | `--grep` (case-insensitive, literal) |

While a filter is active, matching commits are drawn as one continuous line because their real parents
are usually not in the result.

### Rows

- Click a commit to open its details. Click again to close them.
- Right-click (desktop) or long press (phone) a commit, stash or label for its menu.
- Click a branch, remote or tag label for that ref's menu.
- Click the hash to copy it.

---

## Commit details and diffs

On wide layouts the details open below the graph: the summary and file list on the left, the diff on
the right. On phones they open in a sheet, and each file's diff opens in its own sheet.

The summary shows the author, committer, dates, parents, file count and line totals; changed files can
be listed or shown as a folder tree, and each file can be marked as viewed to track a review.

![Commit details with a side-by-side diff and word-level highlights](docs/screenshots/details.png)

### Diff toolbar

| Control                   | Effect                                                          |
| ------------------------- | --------------------------------------------------------------- |
| ‹ ›                       | Previous or next changed file                                   |
| Viewed                    | Marks the file as viewed and advances the review progress       |
| Split / Unified           | Side-by-side or single-column diff (phones always use unified)  |
| ¶                         | Hide whitespace-only changes (`git diff -w`)                    |
| Unfold                    | Show the whole file instead of 3 lines of context              |
| File                      | View the file as it was at this revision                        |
| History                   | Filter the graph to commits that touch this file               |
| Restore                   | Replace the file in the working tree and index with this revision (asks first) |
| Maximize                  | Give the details the whole panel                               |

Side-by-side rows pair each run of removed lines with the run of added lines after it, the way GitHub
does, and highlight the words that differ. Very long lines fall back to a prefix and suffix comparison.

Diffs larger than 2 MB are truncated, and so are files shown at a revision.

---

## Committing from the panel

Open **Uncommitted changes** (click its row, the "N changes" chip, or **Review**):

1. Tick a file's checkbox in **Changes** to stage it, or use **Stage all**. Untick it in **Staged** to
   unstage it.
2. Use the undo icon to discard a file's changes, or **Discard all**. This asks first: tracked files are
   restored to `HEAD` and untracked files are deleted.
3. Write a message, or select **Suggest with AI**.
4. Select **Commit N files to <branch>**, or turn on **Amend last commit** to rewrite the previous
   commit.

Selecting a file shows its diff against `HEAD` beside the form.

![Staging area with the commit form and a file diff](docs/screenshots/changes.png)

---

## Actions reference

Destructive actions show a confirmation with the exact effect. Failed Git commands show their full
output in a dialog you can copy. Right-click a commit (or long press it on a phone) to open its menu.

![Commit menu with tag, branch, cherry-pick, merge, rebase and AI actions](docs/screenshots/menu.png)

### Commit

Add tag (lightweight or annotated) · Create branch (optionally check it out) · Checkout (detached) ·
Cherry pick (optionally without committing; merge commits use `-m 1`) · Revert · Merge into the current
branch (no fast-forward or squash) · Rebase the current branch on it · Reset the current branch (soft,
mixed or hard) · Drop commit (`git rebase --onto <hash>^ <hash>`) · Compare with the selected commit ·
Open on GitHub, GitLab or Bitbucket · Explain with AI · Review with AI · Copy as patch
(`git format-patch`) · Copy hash · Copy subject

### Local branch

Checkout · Rename · Delete (optionally forced) · Merge into the current branch · Rebase the current
branch on it · Compare with the current branch · Summarize with AI · Create pull or merge request ·
Push (choose remote, set upstream, force with lease) · Pull (current branch) · Copy name

### Remote branch

Fetch its remote · Checkout as a new tracking branch · Merge into the current branch · Compare with the
current branch · Create pull or merge request · Delete on the remote · Copy name

### Tag

View details (tagger, date and message of annotated tags) · Push to a remote · Delete · Copy name

### Stash

Apply (optionally reinstating the index) · Pop · Create a branch from it · Drop · Copy name · Copy hash

### Uncommitted changes

Review with AI · Stash (optionally including untracked files) · Reset (mixed or hard) · Clean untracked
files · Compare with the selected commit

### Remotes

**View options → Manage remotes** lists every remote with its URL, and lets you fetch, prune, remove,
and add a remote (optionally fetching it right away).

---

## AI features

| Feature                     | Where                                                        | Context sent to the model                              |
| --------------------------- | ------------------------------------------------------------ | ------------------------------------------------------ |
| Explain with AI             | Commit menu                                                  | `git show --stat --patch` of the commit (first-parent diff for merges) |
| Review with AI              | Commit menu                                                  | Same as above                                          |
| Summarize with AI           | Local branch menu                                            | `git log HEAD..<branch>` and `git diff HEAD...<branch>` |
| Review changes with AI      | Uncommitted changes menu                                     | Staged diff, or `git diff HEAD` and new untracked files |
| Suggest / Rewrite with AI   | Commit form                                                  | Same as above, plus the last 12 commit subjects for style |

How it runs:

- Each request starts a **background agent** in the current workspace: it opens no tab, stays out of
  the sidebar and raises no notifications.
- Git Graph collects the Git output on the daemon and puts it in the prompt, capped at 60 KB, and tells
  the agent not to run commands. The agent therefore needs no tools or permissions, and answers quickly.
- Answers appear as Markdown cards in the **AI panel** on the right (a sheet on phones), with the model
  that produced them. **Copy** copies the answer, **Continue in chat** turns it into a normal agent tab,
  and **×** dismisses it and archives its agent. Closing the Git Graph tab archives unfinished agents.
- Commit message suggestions are plain text, so they work with providers that do not support
  structured output. Code fences, labels and quotes are stripped, and the result fills the message box
  without committing anything. You can cancel while it is writing.

Answers show in the AI panel beside the graph, with the model that produced them.

![AI panel showing an explanation of a commit](docs/screenshots/ai-panel.png)

### Choosing models

Open **View options → AI model for explain and review…** or **AI model for commit messages…**, or use
the model chip in the AI panel header or next to **Suggest with AI**. The picker lists every ready
provider on the host with its models.

- **Auto** (default) uses the provider and model of your most recently active agent, preferring agents
  in the same workspace.
- The commit message model defaults to the explain and review model.
- The choice is a host-scoped plugin setting, shared by every tab, repository and device connected to
  that daemon.

![Model picker for explain, review and summarize](docs/screenshots/ai-models.png)

---

## Keyboard shortcuts

Desktop only, active while the pointer is over the graph so they do not interfere with the rest of
Paseo. Unmodified keys are ignored while you type in a text field.

| Keys                 | Action                                                     |
| -------------------- | ---------------------------------------------------------- |
| Ctrl+F / ⌘F          | Focus the find bar                                         |
| Ctrl+R / ⌘R          | Refresh                                                    |
| Ctrl+H / ⌘H          | Scroll to HEAD                                             |
| ↓ / J, ↑ / K         | Select the next or previous commit                         |
| Esc                  | Close the menu, clear the search, restore or close details |
| Right-click          | Open the menu of a commit, stash or label at the pointer   |

---

## Settings and persisted state

| What                                                                 | Stored in                          | Scope                    |
| -------------------------------------------------------------------- | ---------------------------------- | ------------------------ |
| Branch filter, remotes, ordering, first parent, stashes, diff mode, file tree, whitespace | Workspace tab state | One tab, survives reloads |
| AI models                                                            | Plugin settings document `ai`      | The daemon host          |
| Viewed files                                                         | Memory                             | Until the app reloads    |
| Selected repository on the sidebar screen                            | Memory                             | Until the screen closes  |

---

## How it works

### Runtimes

Paseo compiles each entry into its own bundle:

| Entry               | Runs in                          | Responsibility                                       |
| ------------------- | -------------------------------- | ---------------------------------------------------- |
| `index.server.ts`   | A daemon subprocess              | Runs `git` and answers the plugin RPCs               |
| `index.client.tsx`  | Every Paseo app (desktop, web, mobile) | Registers the panel, screen, sidebar item and commands, and renders the UI |
| `shared/`           | Both                             | Zod RPC contracts, settings and pure logic with tests |

### RPCs

| RPC                       | Purpose                                                                  |
| ------------------------- | ------------------------------------------------------------------------ |
| `git-graph.log`           | Commits, refs, remotes, stashes, upstream tracking and uncommitted count, with ordering and filters |
| `git-graph.details`       | Commit metadata and changed files (with rename detection) against a parent or another commit |
| `git-graph.diff`          | Unified diff of one file, with whitespace and context options            |
| `git-graph.status`        | Staged and unstaged state of each file, and HEAD's message for amending  |
| `git-graph.file-at`       | A file's content at a revision or in the working tree                    |
| `git-graph.tag-details`   | Tagger, date and message of a tag                                        |
| `git-graph.patch`         | `git format-patch` output of a commit                                    |
| `git-graph.merge-base`    | Merge base of HEAD and a ref, for branch comparisons                     |
| `git-graph.ai-context`    | The Git output an AI prompt embeds                                       |
| `git-graph.action`        | Every write operation, as a typed, validated action                     |

RPC names are scoped to the plugin id, so they keep the `git-graph` prefix while the plugin id is
`git-graph-modern`.

### Graph layout

`shared/graph.ts` assigns lanes in one pass over the commits, newest first. Each lane waits for a
specific parent hash; a commit takes the first lane waiting for it (or a free lane for a new tip), lines
converge into it from every lane that waited for it, and its parents either continue its lane, join a
lane already waiting for them, or open new lanes. Every row records line segments in lane coordinates
(`y` = top, node, bottom), so rendering is independent of row height.

Each row is drawn as an inline SVG through Paseo's `Icon` component, because plugins cannot import
`react-native-svg`. `Icon` draws squares, so each row renders a square canvas clipped to the row's graph
column. Day dividers draw the lanes that cross them from the next row's incoming segments.

### Diffs

`shared/diff.ts` parses unified diffs into numbered lines, pairs deletions with additions into split
rows, and computes word-level differences with a token LCS. The same pairing feeds the word highlights
in the unified view.

### AI

`client/ai.tsx` picks the provider and model from the plugin settings or from the most recently active
agent, fetches the Git context from `git-graph.ai-context`, creates a background agent in the workspace
through the Paseo SDK, waits for it to finish, and archives it when its answer is dismissed.

### Right-click and shortcuts

Paseo plugins keep DOM code in `client/web.ts`. Rows carry `data-*` attributes through React Native Web's
`dataSet`, and a document-level `contextmenu` listener scoped to the view's instance maps the click back
to the commit or ref. The same module provides the keyboard listener. On native platforms both are
no-ops.

---

## Security notes

- Git runs through `execFile` without a shell. Arguments are passed as an array, never interpolated
  into a command line.
- Every user-supplied name (branch, tag, remote, path, URL) is rejected if it starts with `-` or contains
  control characters, so it cannot be read as an option. Hashes must be hexadecimal. Stash selectors must
  match `stash@{N}`. Paths are passed after `--`.
- Working-tree file reads are confined to the repository root.
- Git never prompts: `GIT_TERMINAL_PROMPT=0` and a no-op editor are set, so fetch, pull and push succeed
  only when Git can authenticate without a terminal (credential helper or SSH agent).
- Destructive operations require confirmation.
- AI prompts contain diffs of your repository and are sent to the provider of the model you choose.

---

## Project structure

```text
.
├── paseo-plugin.json        # plugin id, name and supported Paseo versions
├── OVERVIEW.md              # listing text for the Paseo plugin registry
├── docs/screenshots/        # images used in the usage scenarios
├── index.client.tsx         # client entry: panel, screen, sidebar item, Command Center items
├── index.server.ts          # server entry: RPC handlers and settings
├── client/
│   ├── panel.tsx            # workspace panel and sidebar screen with repository picker
│   ├── graph-view.tsx       # main view: header, filters, graph list, details, menus, dialogs
│   ├── graph-svg.ts         # SVG for graph rows and day dividers
│   ├── actions.ts           # context menus for commits, branches, tags, stashes
│   ├── details.tsx          # commit summary, file list or tree, diff toolbar
│   ├── diff-view.tsx        # split and unified diff renderer
│   ├── changes.tsx          # staging area and commit form
│   ├── ai.tsx               # background-agent AI tasks, AI panel
│   ├── model-picker.tsx     # AI model chips and picker
│   ├── repo-modals.tsx      # remotes manager and tag details
│   ├── menu.tsx             # anchored context menu and sheet
│   ├── dialogs.tsx          # confirmation and form dialogs for actions
│   ├── ui.tsx               # buttons, labels, avatars, chips, diffstat bar
│   ├── format.ts            # dates, colors, paths, GitHub/GitLab/Bitbucket URLs
│   └── web.ts               # the only DOM code: right-click and keyboard listeners
├── server/
│   └── git.ts               # git execution, parsing and all RPC handlers
└── shared/
    ├── contracts.ts         # Zod RPC contracts and action schema
    ├── settings.ts          # AI model settings document
    ├── graph.ts             # lane layout
    ├── diff.ts              # diff parsing, split rows, word diff
    ├── items.ts             # day dividers and row offsets
    ├── tree.ts              # file tree with collapsed folder chains
    ├── message.ts           # cleanup of AI commit messages
    └── *.test.ts            # tests for the pure modules
```

---

## Development

```bash
npm install                 # TypeScript, React and SDK types for typechecking and tests
npm run typecheck           # tsc --noEmit
npm test                    # node --test on shared/*.test.ts
paseo plugin install "$(pwd)"
paseo plugin reload git-graph-modern   # after each change
paseo plugin logs git-graph-modern     # server output and load errors
```

Guidelines this codebase follows:

- Client UI uses React Native primitives and `@getpaseo/plugin/client/ui` only. No HTML elements,
  `className`, or DOM globals outside `client/web.ts`.
- Every color comes from the theme (`theme.colors`), except the fixed graph lane palette.
- `layout.compact` switches the phone layout.
- Logic that can be tested without React lives in `shared/` with a `*.test.ts` next to it.
- Server handlers validate every user-supplied value before it reaches Git.

Check for accidental DOM usage before releasing:

```bash
rg -n "document\.|window\.|localStorage|navigator\.|className=|onClick=" client/ | grep -v client/web.ts
```

---

## Known limitations

- The graph column is as wide as the widest point of the loaded history.
- Viewed-file marks are kept in memory only.
- AI answers live as long as the Git Graph tab; closing it archives unfinished agents.
- AI context is capped at 60 KB, so very large commits are summarized from a truncated diff.
- **Open on** and **Create pull request** recognize hosts whose name contains `github`, `gitlab` or
  `bitbucket`; other self-hosted servers are not detected.
- Pull and Push buttons run immediately, as in GitHub Desktop; other remote operations ask first only
  when destructive.
- No interactive rebase, conflict resolution UI or submodule support.

---

## Credits

- Inspired by [Git Graph for VS Code](https://github.com/mhutchie/vscode-git-graph) by Michael Hutchison.
- Built on the [Paseo plugin SDK](https://paseo.sh/docs/plugins).
