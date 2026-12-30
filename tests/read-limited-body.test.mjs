import test from "node:test";
import assert from "node:assert/strict";
import { readLimitedBody } from "../lib/read-limited-body.ts";

const encoder = new TextEncoder();

// Use the minimal Fetch Request shape so tests exercise the WHATWG stream
// reader directly across Node versions and test-runner Request implementations.
function makeRequest(body, headers = {}) {
  return { headers: new Headers(headers), body };
}

test("reads a small request body without changing its contents", async () => {
  const stream = new ReadableStream({
    start(controller) {
      controller.enqueue(encoder.encode(JSON.stringify({ event: "created" })));
      controller.close();
    }
  });
  const result = await readLimitedBody(makeRequest(stream), 1024);
  assert.deepEqual(result, { ok: true, body: JSON.stringify({ event: "created" }) });
});

test("rejects a declared content length above the configured limit", async () => {
  assert.deepEqual(
    await readLimitedBody(makeRequest(null, { "content-length": "2048" }), 1024),
    { ok: false, reason: "too_large" }
  );
});

test("enforces the byte limit while streaming chunked bodies", async () => {
  let cancelled = false;
  const stream = new ReadableStream({
    start(controller) {
      controller.enqueue(encoder.encode("1234"));
      controller.enqueue(encoder.encode("5678"));
    },
    cancel() {
      cancelled = true;
    }
  });
  assert.deepEqual(await readLimitedBody(makeRequest(stream), 6), { ok: false, reason: "too_large" });
  assert.equal(cancelled, true);
});

test("returns an empty body when the request has no stream", async () => {
  assert.deepEqual(await readLimitedBody(makeRequest(null), 10), { ok: true, body: "" });
});

test("returns unreadable when the request stream errors", async () => {
  const stream = new ReadableStream({
    start(controller) {
      controller.error(new Error("stream failure"));
    }
  });
  assert.deepEqual(await readLimitedBody(makeRequest(stream), 10), { ok: false, reason: "unreadable" });
});
