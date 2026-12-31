import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("analytics pages through large session and event samples", async () => {
  const source = await readFile(new URL("../app/analytics/page.tsx", import.meta.url), "utf8");
  assert.match(source, /let sessionPageFrom = 2000/);
  assert.match(source, /let eventPageFrom = 2000/);
  assert.match(source, /sessions\.push\(\.\.\.page\)/);
  assert.match(source, /events\.push\(\.\.\.page\)/);
  assert.match(source, /pagedQueryError/);
});

test("analytics reports consented engagement clicks and contextualizes the rate", async () => {
  const source = await readFile(new URL("../app/analytics/page.tsx", import.meta.url), "utf8");
  assert.match(source, /const trackedClicks = events\.filter\(\(event\) => event\.event_type === "click"\)/);
  assert.match(source, /Clicks per session/);
  assert.match(source, /not a unique-user rate/);
  assert.match(source, /No engagement clicks recorded/);
  assert.match(source, /data-leadscope-track/);
});
