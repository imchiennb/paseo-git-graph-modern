import type { GraphRow, GraphSegment } from "./graph";

export type ListItem =
  | { kind: "day"; key: string; label: string; count: number; through: GraphSegment[] }
  | { kind: "commit"; key: string; index: number };

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function dayStart(ms: number): number {
  const d = new Date(ms);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

export function dayLabel(seconds: number, now = Date.now()): string {
  const start = dayStart(seconds * 1000);
  const today = dayStart(now);
  if (start === today) return "Today";
  if (start === dayStart(today - 12 * 3600 * 1000)) return "Yesterday";
  const d = new Date(start);
  const year = d.getFullYear() === new Date(now).getFullYear() ? "" : `, ${d.getFullYear()}`;
  return `${DAYS[d.getDay()]}, ${MONTHS[d.getMonth()]} ${d.getDate()}${year}`;
}

/**
 * Interleaves a day divider before the first commit of each local day. `pinned` items (the
 * uncommitted row) stay above the first divider. The divider carries the lanes entering the
 * next commit's row so the graph continues through it.
 */
export function withDays(
  commits: readonly { hash: string; date: number }[],
  graph: readonly GraphRow[],
  pinned: (hash: string) => boolean,
  now = Date.now(),
): ListItem[] {
  const items: ListItem[] = [];
  let lastDay = -1;
  let divider: Extract<ListItem, { kind: "day" }> | null = null;
  commits.forEach((commit, index) => {
    if (!pinned(commit.hash)) {
      const day = dayStart(commit.date * 1000);
      if (day !== lastDay) {
        lastDay = day;
        divider = {
          kind: "day",
          key: `day-${day}`,
          label: dayLabel(commit.date, now),
          count: 0,
          through: (graph[index]?.segments ?? []).filter((s) => s.y1 === 0),
        };
        items.push(divider);
      }
      if (divider) divider.count++;
    }
    items.push({ kind: "commit", key: commit.hash, index });
  });
  return items;
}

/** Start offset of each item, plus the total height as the last entry. */
export function offsets(items: readonly ListItem[], heightOf: (item: ListItem) => number): number[] {
  const out = [0];
  for (const item of items) out.push(out[out.length - 1]! + heightOf(item));
  return out;
}
