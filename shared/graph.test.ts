import assert from "node:assert/strict";
import { test } from "node:test";
import { computeGraph } from "./graph.ts";

test("linear history stays in lane 0", () => {
  const rows = computeGraph([
    { hash: "c", parents: ["b"] },
    { hash: "b", parents: ["a"] },
    { hash: "a", parents: [] },
  ]);
  assert.deepEqual(rows.map((r) => r.lane), [0, 0, 0]);
  assert.deepEqual(rows.map((r) => r.width), [1, 1, 1]);
  // Tip has no incoming line; root has no outgoing line.
  assert.equal(rows[0]!.segments.some((s) => s.y1 === 0), false);
  assert.equal(rows[2]!.segments.some((s) => s.y2 === 1), false);
});

test("branch and merge use a second lane and rejoin", () => {
  //   m (merge of b2 into a2)
  //   |\
  //   a2 b2
  //   |  |
  //   a1-+   (b2's parent is a1)
  const rows = computeGraph([
    { hash: "m", parents: ["a2", "b2"] },
    { hash: "a2", parents: ["a1"] },
    { hash: "b2", parents: ["a1"] },
    { hash: "a1", parents: [] },
  ]);
  assert.deepEqual(rows.map((r) => r.lane), [0, 0, 1, 0]);
  assert.equal(rows[0]!.width, 2);
  // b2 row: lane 0 passes straight through, lane 1 bends into lane 0 waiting for a1.
  const b2 = rows[2]!;
  assert.ok(b2.segments.some((s) => s.x1 === 0 && s.x2 === 0 && s.y1 === 0.5 && s.y2 === 1));
  assert.ok(b2.segments.some((s) => s.x1 === 1 && s.x2 === 0 && s.y1 === 0.5 && s.y2 === 1));
  // a1 row: both lanes converge into the node.
  const a1 = rows[3]!;
  assert.equal(a1.segments.filter((s) => s.y2 === 0.5 && s.x2 === 0).length, 1);
  assert.equal(a1.width, 1);
});

test("two branch tips get separate lanes and colors", () => {
  const rows = computeGraph([
    { hash: "x", parents: ["base"] },
    { hash: "y", parents: ["base"] },
    { hash: "base", parents: [] },
  ]);
  assert.deepEqual(rows.map((r) => r.lane), [0, 1, 0]);
  assert.notEqual(rows[0]!.color, rows[1]!.color);
  // Lane 1 merges into lane 0 at base: base row has a converging segment from lane 1.
  assert.ok(rows[1]!.segments.some((s) => s.x1 === 1 && s.x2 === 0 && s.y2 === 1));
});

test("uncommitted pseudo commit draws a dashed line", () => {
  const rows = computeGraph(
    [
      { hash: "*", parents: ["h"] },
      { hash: "h", parents: [] },
    ],
    "*",
  );
  assert.ok(rows[0]!.segments.every((s) => s.dashed));
  assert.ok(rows[1]!.segments.some((s) => s.dashed && s.y1 === 0));
});
