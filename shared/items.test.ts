import assert from "node:assert/strict";
import { test } from "node:test";
import { computeGraph } from "./graph.ts";
import { dayLabel, offsets, withDays } from "./items.ts";

const at = (y: number, m: number, d: number, h = 12) => new Date(y, m - 1, d, h).getTime() / 1000;
const NOW = new Date(2026, 11, 1, 15).getTime();

test("day labels", () => {
  assert.equal(dayLabel(at(2026, 12, 1, 9), NOW), "Today");
  assert.equal(dayLabel(at(2026, 11, 30, 23), NOW), "Yesterday");
  assert.equal(dayLabel(at(2026, 11, 23), NOW), "Mon, Nov 23");
  assert.equal(dayLabel(at(2025, 1, 5), NOW), "Sun, Jan 5, 2025");
});

test("dividers group by day, keep the uncommitted row on top, and carry lanes", () => {
  const commits = [
    { hash: "*", parents: ["b"], date: at(2026, 12, 1, 14) },
    { hash: "a", parents: ["c"], date: at(2026, 12, 1, 10) },
    { hash: "b", parents: ["c"], date: at(2026, 12, 1, 9) },
    { hash: "c", parents: [], date: at(2026, 11, 28) },
  ];
  const graph = computeGraph(commits, "*");
  const items = withDays(commits, graph, (h) => h === "*", NOW);
  assert.deepEqual(
    items.map((i) => (i.kind === "day" ? `[${i.label} ${i.count}]` : i.key)),
    ["*", "[Today 2]", "a", "b", "[Sat, Nov 28 1]", "c"],
  );
  const lastDivider = items[4]!;
  assert.ok(lastDivider.kind === "day");
  // b joins a's lane in its own row, so one lane crosses into c.
  assert.equal(lastDivider.through.length, 1);
  assert.deepEqual(offsets(items, (i) => (i.kind === "day" ? 30 : 40)), [0, 40, 70, 110, 150, 180, 220]);
});
