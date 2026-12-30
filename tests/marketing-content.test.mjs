import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("AI marketing API supports a practical traffic acquisition playbook", async () => {
  const source = await readFile(new URL("../app/api/ai/marketing-content/route.ts", import.meta.url), "utf8");
  assert.match(source, /const TYPES = \[[^\]]*"traffic"[^\]]*\] as const/);
  assert.match(source, /traffic:\s*"Build a practical 14-day customer-acquisition playbook/);
  assert.match(source, /type === "social" \|\| type === "traffic"/);
  assert.match(source, /\(type === "social" \|\| type === "traffic"\) && platforms\.length === 0/);
  assert.match(source, /Do not assume an advertising budget/);
});

test("Marketing studio exposes traffic planning and persists traffic drafts", async () => {
  const source = await readFile(new URL("../app/growth/marketing-content-studio.tsx", import.meta.url), "utf8");
  assert.match(source, /traffic: string/);
  assert.match(source, /"product", "seo", "traffic", "social", "email", "ads"/);
  assert.match(source, /type === "social" \|\| type === "traffic"/);
});

test("Downloaded marketing drafts preserve Unicode product names", async () => {
  const source = await readFile(new URL("../app/growth/marketing-content-studio.tsx", import.meta.url), "utf8");
  assert.match(source, /replace\(\/\[\^\\p\{L\}\\p\{N\}-\]\+\/gu/);
  assert.doesNotMatch(source, /\\\\p\{L\}/);
});
