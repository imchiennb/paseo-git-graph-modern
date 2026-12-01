Git Graph shows the commit history of a repository as a colored branch graph, in the style of the Git Graph extension for VS Code, and lets you run common Git operations from it.

Open it in three ways: the Git Graph tab in a workspace (from the new tab menu), Git Graph in the sidebar, which opens a full screen with a repository picker covering every Git project on the host, or the Command Center.

## How it works

The daemon runs the `git` command line in the workspace directory. The graph refreshes every 10 seconds and after each operation. Commands never prompt, so operations that need credentials succeed only when Git can authenticate without a terminal, for example with a credential helper or SSH agent. When a command fails, the full Git output is shown.

Destructive operations, such as hard reset, branch deletion, remote branch deletion and cleaning untracked files, ask for confirmation first.

## Setup

- Paseo 0.18.2 or later, on both the daemon and the app.
- Git 2.31 or later on the daemon host and on its `PATH`. Merge-commit AI context needs the `--diff-merges` option.
- Plugins must be enabled for the daemon, under Settings → Plugins → Enable plugins.
- AI features need at least one coding agent provider configured in Paseo, and a host that supports background agents. The plugin itself needs no account, token or API key; it uses the providers you already have in Paseo.
- Runs on desktop, in the browser, and on iOS and Android, and follows the active Paseo theme, light or dark.

## What you can do

- Browse history with lanes, merge curves, branch, remote and tag labels, stashes, and an uncommitted changes row. Filter to one or more branches, show or hide remote branches and stashes, order by commit date, author date or topology, follow only first parents, and load more commits on demand.
- Right-click a commit, stash or label on desktop, or long press on a phone, to open its actions where you clicked.
- Find commits by message, author, hash prefix or ref name, and step through matches.
- Select a commit to see its message, author, parents and changed files, as a list or a folder tree. The diff opens beside the files, side by side or unified, with changed words highlighted. Hide whitespace changes, show the whole file, view the file at that revision, step between files, mark files as viewed to track a review, and maximize the details.
- Compare any two commits, or a commit with the working tree.
- Commit actions: add a tag, create a branch, check out, cherry pick, revert, drop, merge, rebase, reset (soft, mixed or hard), open the commit on GitHub, GitLab or Bitbucket, and copy the hash or subject.
- Branch actions: check out, rename, delete, merge, rebase, push and pull. Remote branches: fetch, check out as a local branch, merge, or delete on the remote. Tags: view details of annotated tags, push, delete.
- Stash actions: apply, pop, drop, and create a branch from a stash. Uncommitted changes: stash, reset, and clean untracked files.
- Commit from the panel: stage, unstage or discard each file, write a message, commit, or amend the last commit.
- AI without leaving the graph: explain or review a commit, summarize a branch, review uncommitted changes, and suggest a commit message. Each request runs on a hidden background agent; the answer appears in an AI panel beside the graph, and the suggested message fills the commit box. Git Graph puts the relevant diff in the prompt, so the agent runs no commands and needs no permissions. Choose the model for explanations and reviews, and a separate one for commit messages, under View options or from the AI panel; Auto uses the model of your most recently active agent. "Continue in chat" turns an answer into a normal agent tab; dismissing an answer archives its agent.
- Filter the history to one file, one author, or commits whose message contains a phrase across the whole history, not only the loaded commits.
- Compare a branch with the current branch from their merge base, and open a pull or merge request page on GitHub, GitLab or Bitbucket.
- Copy a commit as a patch, restore a file to its version at a commit, and follow `#123` issue links in commit messages.
- Manage remotes: add, remove, fetch and prune.
- Keyboard shortcuts on desktop while the pointer is over the graph: Ctrl+F find, Ctrl+R refresh, Ctrl+H scroll to HEAD, Up/Down or J/K move between commits, Esc close.

## Data and permissions

- All Git work stays on the daemon host and runs through the `git` command line. The plugin keeps no copy of the repository.
- The only network use other than AI is what Git itself does for fetch, pull and push, with the daemon host's own Git credentials.
- AI requests send the Git output the answer is based on — commit metadata and diffs, staged changes, or a branch comparison, truncated at 60 KB — to the provider of the model you choose, and the answer comes back from that provider. Nothing else leaves the host.
- Answers are kept in memory for as long as the Git Graph tab is open. Closing the tab or dismissing an answer archives the background agents it started.
- The chosen AI models are stored as a plugin setting on the daemon host and shared by every tab, repository and device connected to it.
- The plugin runs no sandbox and uses the daemon user's file access; review the source before installing.
- Limitations: no interactive rebase, conflict resolution or submodules. Viewed-file marks are kept in memory only. AI context is truncated at 60 KB, so large commits are summarized from a partial diff. Open on and pull request links recognize hosts whose name contains github, gitlab or bitbucket; other self-hosted servers are not detected.
