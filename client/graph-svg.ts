import { type GraphRow, type GraphSegment, graphColor } from "../shared/graph";

export const LANE_WIDTH = 18;
export const LANE_WIDTH_COMPACT = 12;

export interface RowSvgOptions {
  /** Pixel width of the graph column. */
  width: number;
  laneWidth: number;
  height: number;
  /** Hollow dashed node, for the uncommitted row. */
  hollow: boolean;
  /** HEAD: a filled node with an outer ring. */
  head?: boolean;
  /** Merge commits get a smaller node. */
  merge?: boolean;
  /** Row background, used as a halo so lines stop short of the node. */
  background: string;
  mutedColor: string;
  /** Lane color overridden to the muted color (the uncommitted row). */
  muted: boolean;
  /** Stash node: a ring with a dot, as Git Graph draws it. */
  stash?: boolean;
}

const STROKE = 2;

function svgDoc(size: number, body: string): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" width="${size}" height="${size}">${body}</svg>`;
}

function path(s: GraphSegment, lw: number, h: number, color: string): string {
  const x1 = s.x1 * lw + lw / 2;
  const x2 = s.x2 * lw + lw / 2;
  const y1 = s.y1 * h;
  const y2 = s.y2 * h;
  const dash = s.dashed ? ' stroke-dasharray="3 3"' : "";
  // Lane changes bend inside the row's half with a smooth S curve.
  const d =
    x1 === x2
      ? `M${x1} ${y1}L${x2} ${y2}`
      : `M${x1} ${y1}C${x1} ${y1 + (y2 - y1) * 0.6} ${x2} ${y2 - (y2 - y1) * 0.6} ${x2} ${y2}`;
  return `<path d="${d}" fill="none" stroke="${color}" stroke-width="${STROKE}" stroke-linecap="round"${dash}/>`;
}

/**
 * Builds one row's graph as SVG markup. `Icon` draws an SVG square, so the canvas is a square of
 * max(width, height) and the caller clips it to `width` x `height`.
 */
export function rowSvg(row: GraphRow, options: RowSvgOptions): { svg: string; size: number } {
  const size = Math.max(options.width, options.height);
  const h = options.height;
  const lw = options.laneWidth;
  const parts = row.segments.map((s) => path(s, lw, h, s.dashed ? options.mutedColor : graphColor(s.color)));
  const color = options.muted ? options.mutedColor : graphColor(row.color);
  const cx = row.lane * lw + lw / 2;
  const cy = h / 2;
  const r = lw >= 16 ? 5 : 4;
  const bg = options.background;
  if (options.hollow) {
    parts.push(`<circle cx="${cx}" cy="${cy}" r="${r}" fill="${bg}" stroke="${color}" stroke-width="2" stroke-dasharray="2 2"/>`);
  } else if (options.stash) {
    parts.push(
      `<circle cx="${cx}" cy="${cy}" r="${r + 1}" fill="${bg}" stroke="${color}" stroke-width="1.75"/>`,
      `<circle cx="${cx}" cy="${cy}" r="${r - 2.5}" fill="${color}"/>`,
    );
  } else if (options.head) {
    parts.push(
      `<circle cx="${cx}" cy="${cy}" r="${r + 3.5}" fill="${bg}" stroke="${color}" stroke-width="1.5"/>`,
      `<circle cx="${cx}" cy="${cy}" r="${r - 0.5}" fill="${color}"/>`,
    );
  } else {
    const nr = options.merge ? r - 1.5 : r;
    parts.push(`<circle cx="${cx}" cy="${cy}" r="${nr}" fill="${color}" stroke="${bg}" stroke-width="2"/>`);
  }
  return { svg: svgDoc(size, parts.join("")), size };
}

/** Straight lanes for a divider row, from the segments that enter the next row at its top. */
export function throughSvg(
  through: readonly GraphSegment[],
  options: { width: number; height: number; laneWidth: number; mutedColor: string },
): { svg: string; size: number } {
  const size = Math.max(options.width, options.height);
  const parts = through.map((s) =>
    path(
      { x1: s.x1, y1: 0, x2: s.x1, y2: 1, color: s.color, dashed: s.dashed },
      options.laneWidth,
      options.height,
      s.dashed ? options.mutedColor : graphColor(s.color),
    ),
  );
  return { svg: svgDoc(size, parts.join("")), size };
}
