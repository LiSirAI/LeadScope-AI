import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("primary navigation exposes all core product areas including data sources", async () => {
  const source = await readFile(new URL("../app/app-navigation.tsx", import.meta.url), "utf8");
  for (const path of ['"/"', '"/leads"', '"/growth"', '"/analytics"', '"/sources"']) {
    assert.ok(source.includes(path), `Missing primary navigation route: ${path}`);
  }
  assert.match(source, /href: "\/sources", key: "sources"/);
});
