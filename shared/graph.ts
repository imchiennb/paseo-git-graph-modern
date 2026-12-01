/**
 * Lane layout for the commit graph. Commits arrive newest first; each row gets the lane of its
 * node and the line segments drawn through that row. Coordinates: `x` is a lane index, `y` is
 * 0 (row top), 0.5 (node), or 1 (row bottom).
 */
export interface GraphSegment {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  color: number;
  dashed?: boolean;
}

export interface GraphRow {
  lane: number;
  color: number;
  segments: GraphSegment[];
  /** Number of lanes this row touches. */
  width: number;
}

export interface GraphInput {
  hash: string;
  parents: readonly string[];
}

interface Lane {
  hash: string;
  color: number;
  dashed: boolean;
}

/** `dashedHash` marks a pseudo commit (uncommitted changes) whose line to its parent is dashed. */
export function computeGraph(commits: readonly GraphInput[], dashedHash?: string): GraphRow[] {
  const lanes: (Lane | null)[] = [];
  let nextColor = 0;
  const rows: GraphRow[] = [];

  const allocate = (): number => {
    const free = lanes.indexOf(null);
    return free === -1 ? lanes.length : free;
  };

  for (const commit of commits) {
    const segments: GraphSegment[] = [];
    const incoming: number[] = [];
    lanes.forEach((lane, index) => {
      if (lane?.hash === commit.hash) incoming.push(index);
    });

    let laneIndex: number;
    let color: number;
    if (incoming.length > 0) {
      laneIndex = incoming[0]!;
      color = lanes[laneIndex]!.color;
    } else {
      laneIndex = allocate();
      color = nextColor++;
    }

    // Top half: lines passing through, and lines converging into this node.
    lanes.forEach((lane, index) => {
      if (!lane) return;
      if (lane.hash === commit.hash) {
        segments.push({ x1: index, y1: 0, x2: laneIndex, y2: 0.5, color: lane.color, dashed: lane.dashed });
      } else {
        segments.push({ x1: index, y1: 0, x2: index, y2: 0.5, color: lane.color, dashed: lane.dashed });
      }
    });
    for (const index of incoming) lanes[index] = null;

    // Bottom half: lines to parents.
    const dashed = commit.hash === dashedHash;
    const created = new Set<number>();
    commit.parents.forEach((parent, parentIndex) => {
      const existing = lanes.findIndex((lane) => lane?.hash === parent);
      if (existing !== -1) {
        // Joins a lane that already waits for this parent (e.g. a merge of an older branch point).
        segments.push({
          x1: laneIndex,
          y1: 0.5,
          x2: existing,
          y2: 1,
          color: parentIndex === 0 ? color : lanes[existing]!.color,
          dashed,
        });
        return;
      }
      let target: number;
      let laneColor: number;
      if (parentIndex === 0 && !lanes[laneIndex]) {
        target = laneIndex;
        laneColor = color;
      } else {
        target = allocate();
        laneColor = nextColor++;
      }
      while (lanes.length <= target) lanes.push(null);
      created.add(target);
      lanes[target] = { hash: parent, color: laneColor, dashed };
      segments.push({ x1: laneIndex, y1: 0.5, x2: target, y2: 1, color: laneColor, dashed });
    });

    // Continue every other lane through the bottom half.
    lanes.forEach((lane, index) => {
      if (!lane) return;
      if (!created.has(index)) {
        segments.push({ x1: index, y1: 0.5, x2: index, y2: 1, color: lane.color, dashed: lane.dashed });
      }
    });

    while (lanes.length > 0 && lanes[lanes.length - 1] === null) lanes.pop();

    let width = laneIndex + 1;
    for (const s of segments) width = Math.max(width, s.x1 + 1, s.x2 + 1);
    rows.push({ lane: laneIndex, color, segments, width });
  }
  return rows;
}

/** Git Graph's default palette. */
export const GRAPH_COLORS = [
  "#0085d9",
  "#d9008f",
  "#00d90a",
  "#d98500",
  "#a300d9",
  "#ff0000",
  "#00d9cc",
  "#e138e8",
  "#85d900",
  "#dc5b23",
  "#6f24d6",
  "#ffcc00",
] as const;

export function graphColor(index: number): string {
  return GRAPH_COLORS[index % GRAPH_COLORS.length]!;
}
