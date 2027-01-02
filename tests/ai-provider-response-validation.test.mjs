import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("AI provider response parsing treats malformed JSON and non-string content as a refundable failure", async () => {
  const source = await readFile(new URL("../app/api/ai/marketing-content/route.ts", import.meta.url), "utf8");
  assert.match(source, /const result: unknown = await response\.json\(\)/);
  assert.match(source, /typeof result === "object" && !Array\.isArray\(result\)/);
  assert.match(source, /typeof rawContent === "string"/);
  assert.match(source, /if \(!content\)/);
  const emptyContentBranch = source.slice(source.indexOf("if (!content)"), source.indexOf("return NextResponse.json({ content"));
  assert.match(emptyContentBranch, /refundUsage\(\)/);
  assert.match(emptyContentBranch, /AI_USAGE_REFUND_PENDING/);
});

test("AI provider network, HTTP and response-shape failures all attempt usage refunds", async () => {
  const source = await readFile(new URL("../app/api/ai/marketing-content/route.ts", import.meta.url), "utf8");
  const providerSection = source.slice(source.indexOf("let response: Response"), source.indexOf("return NextResponse.json({ content"));
  assert.equal((providerSection.match(/refundUsage\(\)/g) || []).length, 4);
  assert.match(providerSection, /catch \{[\s\S]*?refundUsage\(\)/);
  assert.match(providerSection, /if \(!response\.ok\)[\s\S]*?refundUsage\(\)/);
  assert.match(providerSection, /if \(!content\)[\s\S]*?refundUsage\(\)/);
});

test("AI marketing API rejects unsupported languages instead of silently generating English", async () => {
  const source = await readFile(new URL("../app/api/ai/marketing-content/route.ts", import.meta.url), "utf8");
  assert.match(source, /const languageValid = body\.language === undefined \|\| body\.language === "en" \|\| body\.language === "de" \|\| body\.language === "zh"/);
  assert.match(source, /!languageValid/);
});
