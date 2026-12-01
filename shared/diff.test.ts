import assert from "node:assert/strict";
import { test } from "node:test";
import { parseDiff, toSplitRows, unifiedWords, wordDiff } from "./diff.ts";

test("parses hunks with line numbers and drops headers", () => {
  const lines = parseDiff(
    "diff --git a/x b/x\nindex 1..2 100644\n--- a/x\n+++ b/x\n@@ -3,3 +3,3 @@ fn\n a\n-b\n+B\n c\n\\ No newline at end of file\n",
  );
  assert.deepEqual(
    lines.map((l) => [l.kind, l.text, l.oldNo ?? null, l.newNo ?? null]),
    [
      ["hunk", "@@ -3,3 +3,3 @@ fn", null, null],
      ["ctx", "a", 3, 3],
      ["del", "b", 4, null],
      ["add", "B", null, 4],
      ["ctx", "c", 5, 5],
      ["note", "No newline at end of file", null, null],
    ],
  );
});

test("binary and empty diffs", () => {
  assert.deepEqual(parseDiff("").length, 0);
  assert.equal(parseDiff("diff --git a/i b/i\nBinary files a/i and b/i differ\n")[0]!.kind, "binary");
});

test("split rows pair deletions with additions and fill gaps", () => {
  const lines = parseDiff("@@ -1,4 +1,3 @@\n a\n-old one\n-gone\n+new one\n b\n");
  const rows = toSplitRows(lines);
  const shape = rows.map((r) =>
    r.kind === "pair" ? [r.left ? `${r.left.kind}${r.left.no}` : "-", r.right ? `${r.right.kind}${r.right.no}` : "-"] : [r.kind],
  );
  assert.deepEqual(shape, [["hunk"], ["ctx1", "ctx1"], ["del2", "add2"], ["del3", "-"], ["ctx4", "ctx3"]]);
  const paired = rows[2]!;
  assert.ok(paired.kind === "pair");
  assert.deepEqual(paired.left!.parts, [
    { text: "old", changed: true },
    { text: " one", changed: false },
  ]);
  assert.deepEqual(paired.right!.parts, [
    { text: "new", changed: true },
    { text: " one", changed: false },
  ]);
  const words = unifiedWords(rows);
  assert.equal(words.size, 2);
});

test("word diff keeps shared tokens", () => {
  const { left, right } = wordDiff("const a = foo(1);", "const a = bar(1, 2);");
  assert.equal(left.filter((s) => s.changed).map((s) => s.text).join("|"), "foo");
  assert.equal(right.filter((s) => s.changed).map((s) => s.text).join("|"), "bar|, 2");
  assert.equal(left.map((s) => s.text).join(""), "const a = foo(1);");
});
