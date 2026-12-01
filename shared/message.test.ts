import assert from "node:assert/strict";
import { test } from "node:test";
import { cleanCommitMessage } from "./message.ts";

test("plain reply passes through with one blank line", () => {
  assert.equal(cleanCommitMessage("feat: add x\nBody line"), "feat: add x\n\nBody line");
  assert.equal(cleanCommitMessage("  fix: y  \n\n\nWhy.\n"), "fix: y\n\nWhy.");
});

test("fences, labels and quotes are removed", () => {
  assert.equal(cleanCommitMessage("Here you go:\n```\nchore: bump deps\n\nKeeps CI green.\n```\nHope it helps"), "chore: bump deps\n\nKeeps CI green.");
  assert.equal(cleanCommitMessage("**Commit message:** docs: fix typo"), "docs: fix typo");
  assert.equal(cleanCommitMessage('"refactor: split module"'), "refactor: split module");
});
