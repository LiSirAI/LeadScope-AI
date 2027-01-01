import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("website tracker exposes a consent-gated manual event hook", async () => {
  const source = await readFile(new URL("../public/leadscope.js", import.meta.url), "utf8");
  assert.match(source, /track:\s*\(\)\s*=>\s*\{\s*if \(started\) send\("click"/);
  assert.match(source, /getContext:/);
});

test("website tracker records outbound link and form intent without collecting form values", async () => {
  const source = await readFile(new URL("../public/leadscope.js", import.meta.url), "utf8");
  assert.match(source, /destination\.origin !== location\.origin/);
  assert.match(source, /document\.addEventListener\("submit"/);
  assert.match(source, /Never inspect or transmit form values or field names/);
  assert.match(source, /event\.isTrusted/);
  assert.match(source, /if \(!started/);
  assert.doesNotMatch(source, /new FormData\(/);
});


test("public tracking endpoints reject null and array JSON bodies before property access", async () => {
  const track = await readFile(new URL("../app/api/track/route.ts", import.meta.url), "utf8");
  const withdraw = await readFile(new URL("../app/api/track/withdraw/route.ts", import.meta.url), "utf8");
  assert.match(track, /payload = JSON\.parse\(raw\)[\s\S]*?if \(!payload \|\| Array\.isArray\(payload\) \|\| typeof payload !== "object"\)/);
  assert.match(withdraw, /body = JSON\.parse\(rawBody\)[\s\S]*?if \(!body \|\| Array\.isArray\(body\) \|\| typeof body !== "object"\)/);
});
