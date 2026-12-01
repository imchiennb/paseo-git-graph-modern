import assert from "node:assert/strict";
import { test } from "node:test";
import { fileTree } from "./tree.ts";

test("groups files under folders and collapses single-child chains", () => {
  const rows = fileTree([
    { path: "README.md" },
    { path: "src/components/Button.tsx" },
    { path: "src/components/Card.tsx" },
    { path: "src/index.ts" },
    { path: "deep/a/b/c.txt" },
  ]);
  assert.deepEqual(
    rows.map((r) => (r.kind === "dir" ? `${"  ".repeat(r.depth)}${r.name}/` : `${"  ".repeat(r.depth)}${r.file.path.split("/").pop()}`)),
    ["deep/a/b/", "  c.txt", "src/", "  components/", "    Button.tsx", "    Card.tsx", "  index.ts", "README.md"],
  );
});
