export interface DiffLine {
  key: number;
  kind: "hunk" | "add" | "del" | "ctx" | "note" | "binary";
  text: string;
  oldNo?: number;
  newNo?: number;
}

/** Parses unified diff text into display lines; file headers are dropped. */
export function parseDiff(text: string): DiffLine[] {
  const out: DiffLine[] = [];
  let oldNo = 0;
  let newNo = 0;
  let inHunk = false;
  text.replace(/\n$/, "").split("\n").forEach((line, key) => {
    const hunk = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@(.*)$/.exec(line);
    if (hunk) {
      oldNo = Number(hunk[1]);
      newNo = Number(hunk[2]);
      inHunk = true;
      out.push({ key, kind: "hunk", text: line });
      return;
    }
    if (!inHunk) {
      if (line.startsWith("Binary files")) out.push({ key, kind: "binary", text: "Binary file changed" });
      return;
    }
    if (line.startsWith("diff --git")) {
      inHunk = false;
      return;
    }
    if (line.startsWith("+")) out.push({ key, kind: "add", text: line.slice(1), newNo: newNo++ });
    else if (line.startsWith("-")) out.push({ key, kind: "del", text: line.slice(1), oldNo: oldNo++ });
    else if (line.startsWith("\\")) out.push({ key, kind: "note", text: line.slice(2) });
    else out.push({ key, kind: "ctx", text: line.slice(1), oldNo: oldNo++, newNo: newNo++ });
  });
  return out;
}

export interface Segment {
  text: string;
  changed: boolean;
}

export interface SplitSide {
  /** Key of the source DiffLine. */
  key: number;
  no: number;
  kind: "add" | "del" | "ctx";
  text: string;
  /** Word-level segments when the line was paired with a changed counterpart. */
  parts?: Segment[];
}

export type SplitRow =
  | { key: number; kind: "hunk" | "note" | "binary"; text: string }
  | { key: number; kind: "pair"; left?: SplitSide; right?: SplitSide };

const TOKEN = /\w+|\s+|[^\w\s]/g;
const MAX_LCS_CELLS = 40_000;

function merge(parts: Segment[]): Segment[] {
  const out: Segment[] = [];
  for (const p of parts) {
    const last = out[out.length - 1];
    if (last && last.changed === p.changed) last.text += p.text;
    else if (p.text) out.push({ ...p });
  }
  return out;
}

/** Token-level diff of two lines; returns the changed segments of each side. */
export function wordDiff(a: string, b: string): { left: Segment[]; right: Segment[] } {
  const ta = a.match(TOKEN) ?? [];
  const tb = b.match(TOKEN) ?? [];
  if (ta.length * tb.length > MAX_LCS_CELLS) {
    // shortcut: prefix/suffix only for very long lines; exact LCS would be too slow per render.
    let p = 0;
    while (p < a.length && p < b.length && a[p] === b[p]) p++;
    let s = 0;
    while (s < a.length - p && s < b.length - p && a[a.length - 1 - s] === b[b.length - 1 - s]) s++;
    const side = (x: string) =>
      merge([
        { text: x.slice(0, p), changed: false },
        { text: x.slice(p, x.length - s), changed: true },
        { text: x.slice(x.length - s), changed: false },
      ]);
    return { left: side(a), right: side(b) };
  }
  const n = ta.length;
  const m = tb.length;
  const dp: number[][] = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      dp[i]![j] = ta[i] === tb[j] ? dp[i + 1]![j + 1]! + 1 : Math.max(dp[i + 1]![j]!, dp[i]![j + 1]!);
    }
  }
  const left: Segment[] = [];
  const right: Segment[] = [];
  let i = 0;
  let j = 0;
  while (i < n || j < m) {
    if (i < n && j < m && ta[i] === tb[j]) {
      left.push({ text: ta[i]!, changed: false });
      right.push({ text: tb[j]!, changed: false });
      i++;
      j++;
    } else if (j < m && (i >= n || dp[i]![j + 1]! >= dp[i + 1]![j]!)) {
      right.push({ text: tb[j++]!, changed: true });
    } else {
      left.push({ text: ta[i++]!, changed: true });
    }
  }
  return { left: merge(left), right: merge(right) };
}

/**
 * Pairs each run of deleted lines with the run of added lines after it, as GitHub's split view does.
 * Paired lines get word-level segments; unpaired lines leave the other side empty.
 */
export function toSplitRows(lines: readonly DiffLine[]): SplitRow[] {
  const rows: SplitRow[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i]!;
    if (line.kind === "hunk" || line.kind === "note" || line.kind === "binary") {
      rows.push({ key: line.key, kind: line.kind, text: line.text });
      i++;
      continue;
    }
    if (line.kind === "ctx") {
      rows.push({
        key: line.key,
        kind: "pair",
        left: { key: line.key, no: line.oldNo!, kind: "ctx", text: line.text },
        right: { key: line.key, no: line.newNo!, kind: "ctx", text: line.text },
      });
      i++;
      continue;
    }
    const dels: DiffLine[] = [];
    const adds: DiffLine[] = [];
    while (i < lines.length && lines[i]!.kind === "del") dels.push(lines[i++]!);
    while (i < lines.length && lines[i]!.kind === "add") adds.push(lines[i++]!);
    const count = Math.max(dels.length, adds.length);
    for (let k = 0; k < count; k++) {
      const d = dels[k];
      const a = adds[k];
      const words = d && a ? wordDiff(d.text, a.text) : null;
      rows.push({
        key: (d ?? a)!.key,
        kind: "pair",
        left: d ? { key: d.key, no: d.oldNo!, kind: "del", text: d.text, parts: words?.left } : undefined,
        right: a ? { key: a.key, no: a.newNo!, kind: "add", text: a.text, parts: words?.right } : undefined,
      });
    }
  }
  return rows;
}

/** Word segments for the unified view, keyed by DiffLine key, from the same pairing as the split view. */
export function unifiedWords(rows: readonly SplitRow[]): Map<number, Segment[]> {
  const map = new Map<number, Segment[]>();
  for (const row of rows) {
    if (row.kind !== "pair" || !row.left?.parts || !row.right?.parts) continue;
    map.set(row.left.key, row.left.parts);
    map.set(row.right.key, row.right.parts);
  }
  return map;
}
