import { graphColor } from "../shared/graph";

/** Appends an alpha byte to a #rrggbb color; other color formats fall back to transparent. */
export function withAlpha(color: string, alpha: number): string {
  if (!/^#[0-9a-f]{6}$/i.test(color)) return "transparent";
  return `${color}${Math.round(Math.max(0, Math.min(1, alpha)) * 255)
    .toString(16)
    .padStart(2, "0")}`;
}

const pad = (n: number) => String(n).padStart(2, "0");
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export function formatDate(seconds: number): string {
  const d = new Date(seconds * 1000);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function relativeTime(seconds: number, now = Date.now()): string {
  const diff = Math.max(0, now / 1000 - seconds);
  if (diff < 60) return "just now";
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
  if (diff < 7 * 86400) return `${Math.floor(diff / 86400)}d ago`;
  const d = new Date(seconds * 1000);
  const sameYear = d.getFullYear() === new Date(now).getFullYear();
  return sameYear ? `${MONTHS[d.getMonth()]} ${d.getDate()}` : `${MONTHS[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()}`;
}

export function shortHash(hash: string): string {
  return hash.slice(0, 7);
}

export function initials(name: string): string {
  const parts = name.trim().split(/[\s._-]+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase();
  return (parts[0]![0]! + parts[parts.length - 1]![0]!).toUpperCase();
}

/** Stable per-person color from the graph palette. */
export function personColor(name: string): string {
  let h = 0;
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return graphColor(h);
}

export function splitPath(path: string): { dir: string; name: string } {
  const i = path.lastIndexOf("/");
  return i < 0 ? { dir: "", name: path } : { dir: path.slice(0, i + 1), name: path.slice(i + 1) };
}

export interface RepoWeb {
  host: "GitHub" | "GitLab" | "Bitbucket";
  base: string;
}

/** Web home of a repository on GitHub, GitLab or Bitbucket, from a remote URL. */
export function repoWeb(remoteUrl: string): RepoWeb | null {
  const m =
    /^(?:https?:\/\/(?:[^@/]+@)?|ssh:\/\/(?:[^@/]+@)?|[^@/]+@)([^/:]+)(?::\d+)?[:/](.+?)(?:\.git)?\/?$/.exec(remoteUrl.trim());
  if (!m) return null;
  const host = m[1]!.toLowerCase();
  const base = `https://${host}/${m[2]!.replace(/^\//, "")}`;
  if (host.includes("bitbucket")) return { host: "Bitbucket", base };
  if (host.includes("gitlab")) return { host: "GitLab", base };
  if (host.includes("github")) return { host: "GitHub", base };
  return null;
}

/** Web page of a commit for GitHub, GitLab or Bitbucket, from a remote URL. */
export function commitWebUrl(remoteUrl: string, hash: string): { host: string; url: string } | null {
  const web = repoWeb(remoteUrl);
  if (!web) return null;
  const path = web.host === "Bitbucket" ? "commits" : web.host === "GitLab" ? "-/commit" : "commit";
  return { host: web.host, url: `${web.base}/${path}/${hash}` };
}

/** Page that starts a pull or merge request from `branch`. */
export function pullRequestUrl(web: RepoWeb, branch: string): string {
  const b = encodeURIComponent(branch);
  if (web.host === "GitLab") return `${web.base}/-/merge_requests/new?merge_request%5Bsource_branch%5D=${b}`;
  if (web.host === "Bitbucket") return `${web.base}/pull-requests/new?source=${b}`;
  return `${web.base}/compare/${branch.split("/").map(encodeURIComponent).join("/")}?expand=1`;
}

export function issueUrl(web: RepoWeb, id: string): string {
  return web.host === "GitLab" ? `${web.base}/-/issues/${id}` : `${web.base}/issues/${id}`;
}
