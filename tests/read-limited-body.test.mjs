import test from "node:test";
import assert from "node:assert/strict";
import { readLimitedBody } from "../lib/read-limited-body.ts";

const encoder = new TextEncoder();

test("reads a small request body without changing its contents", async () => {
  const request = new Request("https://example.test/webhook", {
    method: "POST",
    body: JSON.stringify({ event: "created" })
  });
  const result = await readLimitedBody(request, 1024);
  assert.deepEqual(result, { ok: true, body: JSON.stringify({ event: "created" }) });
});

test("rejects a declared content length above the configured limit", async () => {
  const request = new Request("https://example.test/webhook", {
    method: "POST",
    headers: { "content-length": "2048" },
    body: null
  });
  assert.deepEqual(await readLimitedBody(request, 1024), { ok: false, reason: "too_large" });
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
  const request = new Request("https://example.test/webhook", {
    method: "POST",
    body: stream,
    duplex: "half"
  });
  assert.deepEqual(await readLimitedBody(request, 6), { ok: false, reason: "too_large" });
  assert.equal(cancelled, true);
});

test("returns an empty body when the request has no stream", async () => {
  const request = new Request("https://example.test/webhook", {
    method: "POST",
    body: null
  });
  assert.deepEqual(await readLimitedBody(request, 10), { ok: true, body: "" });
});

test("returns unreadable when the request stream errors", async () => {
  const stream = new ReadableStream({
    start(controller) {
      controller.error(new Error("stream failure"));
    }
  });
  const request = new Request("https://example.test/webhook", {
    method: "POST",
    body: stream,
    duplex: "half"
  });
  assert.deepEqual(await readLimitedBody(request, 10), { ok: false, reason: "unreadable" });
});
