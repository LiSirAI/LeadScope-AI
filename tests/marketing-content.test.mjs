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
  assert.match(source, /"product", "landing", "seo", "traffic", "social", "email", "ads"/);
  assert.match(source, /type === "social" \|\| type === "traffic"/);
});

test("Downloaded marketing drafts preserve Unicode product names", async () => {
  const source = await readFile(new URL("../app/growth/marketing-content-studio.tsx", import.meta.url), "utf8");
  assert.match(source, /replace\(/);
  assert.match(source, /\\p\{L\}/);
});

test("Saved marketing drafts preserve and restore the complete creative brief", async () => {
  const source = await readFile(new URL("../app/growth/marketing-content-studio.tsx", import.meta.url), "utf8");
  assert.match(source, /audience\?: string; features\?: string; offer\?: string; tone\?: string; platforms\?: string\[\]/);
  assert.match(source, /brief: \{ audience, features, offer, tone, platforms \}/);
  assert.match(source, /setAudience\(draft\.audience \|\| ""\)/);
  assert.match(source, /setFeatures\(draft\.features \|\| ""\)/);
  assert.match(source, /setOffer\(draft\.offer \|\| ""\)/);
  assert.match(source, /setTone\(draft\.tone \|\| "Clear, helpful and persuasive"\)/);
  assert.match(source, /setPlatforms\(Array\.isArray\(draft\.platforms\)/);
});

test("Marketing studio supports a landing page conversion blueprint", async () => {
  const api = await readFile(new URL("../app/api/ai/marketing-content/route.ts", import.meta.url), "utf8");
  const studio = await readFile(new URL("../app/growth/marketing-content-studio.tsx", import.meta.url), "utf8");
  assert.match(api, /"landing"/);
  assert.match(api, /conversion-focused ecommerce landing page blueprint/);
  assert.match(api, /A\/B test plan/);
  assert.match(studio, /"landing"/);
  assert.match(studio, /落地页转化/);
  assert.match(studio, /Landing page/);
});

test("Analytics AI availability reads Cloudflare Worker runtime secrets", async () => {
  const source = await readFile(new URL("../app/analytics/page.tsx", import.meta.url), "utf8");
  assert.match(source, /import \{ getRuntimeSecret \} from "@\/lib\/cloudflare-env"/);
  assert.match(source, /configured=\{Boolean\(getRuntimeSecret\("OPENAI_API_KEY"\) && getRuntimeSecret\("SUPABASE_SERVICE_ROLE_KEY"\)\)\}/);
  assert.doesNotMatch(source, /process\.env\.(?:OPENAI_API_KEY|SUPABASE_SERVICE_ROLE_KEY)/);
});

test("Analytics empty states direct merchants to technical verification, not script installation", async () => {
  const source = await readFile(new URL("../app/analytics/page.tsx", import.meta.url), "utf8");
  assert.match(source, /Ask your technical team to verify the website integration, visitor-consent flow, and workspace tracking settings/);
  assert.match(source, /ask your technical team to verify tracking coverage across the site/);
  assert.doesNotMatch(source, /Install the website script|the tracking script is installed|ensure the tracker is installed/);
});

test("Marketing studio locks the brief while generating and keeps iOS downloads alive", async () => {
  const source = await readFile(new URL("../app/growth/marketing-content-studio.tsx", import.meta.url), "utf8");
  assert.match(source, /aria-busy=\{loading\}/);
  assert.match(source, /disabled=\{loading\} className=\{type === item/);
  assert.match(source, /<fieldset className="growth-platform-picker" disabled=\{loading\}>/);
  assert.match(source, /window\.setTimeout\(\(\) => URL\.revokeObjectURL\(url\), 1000\)/);
});

test("Shopify order sync renews its lease and guards cursor writes against stale workers", async () => {
  const source = await readFile(new URL("../app/api/shopify/sync/route.ts", import.meta.url), "utf8");
  assert.match(source, /Renew the lease before each page/);
  assert.match(source, /const renewedUntil = new Date\(Date\.now\(\) \+ 15 \* 60 \* 1000\)/);
  assert.match(source, /\.eq\("order_sync_lock_until", lockUntil\)/);
  assert.match(source, /if \(cursorError \|\| !cursorSaved\)/);
  assert.match(source, /if \(syncError \|\| !syncSaved\)/);
});

test("Marketing drafts use authenticated workspace-scoped cloud storage with local fallback", async () => {
  const api = await readFile(new URL("../app/api/marketing-drafts/route.ts", import.meta.url), "utf8");
  const studio = await readFile(new URL("../app/growth/marketing-content-studio.tsx", import.meta.url), "utf8");
  const migration = await readFile(new URL("../supabase/migrations/20261231062000_marketing_content_drafts.sql", import.meta.url), "utf8");
  assert.match(api, /supabase\.auth\.getUser\(\)/);
  assert.match(api, /tenant_members/);
  assert.match(api, /marketing_content_drafts/);
  assert.match(api, /export async function GET/);
  assert.match(api, /export async function POST/);
  assert.match(api, /export async function DELETE/);
  assert.match(api, /\.update\(values\)/);
  assert.match(api, /\.insert\(\{ \.\.\.values, created_by: access\.user\.id \}\)/);
  assert.match(api, /item\.length <= 40/);
  assert.match(migration, /enable row level security/i);
  assert.match(migration, /marketing_drafts_select_member/);
  assert.match(migration, /marketing_drafts_insert_member/);
  assert.match(migration, /marketing_drafts_update_member/);
  assert.match(migration, /marketing_drafts_delete_member/);
  assert.match(migration, /revoke truncate, references, trigger on public\.marketing_content_drafts from authenticated/i);
  assert.match(studio, /\/api\/marketing-drafts\?workspaceId=/);
  assert.match(studio, /available on other devices/);
  assert.match(studio, /Cloud workspace · local fallback/);
  assert.doesNotMatch(studio, /Stored in this browser only/);
  assert.match(studio, /Draft saved on this device/);
});

test("Shopify sync explains lock conflicts in all supported locales and exposes accessible busy state", async () => {
  const source = await readFile(new URL("../app/sources/shopify-sync.tsx", import.meta.url), "utf8");
  assert.match(source, /alreadyRunning:/);
  assert.match(source, /该商店已有订单同步任务正在运行/);
  assert.match(source, /Für diesen Shop läuft bereits eine Bestellsynchronisierung/);
  assert.match(source, /response\.status === 409/);
  assert.match(source, /aria-busy=\{busy\}/);
  assert.match(source, /aria-live="polite"/);
  assert.match(source, /if \(busy \|\| !canSyncOrders\) return/);
});


test("Marketing draft save prevents duplicate submissions while a cloud save is pending", async () => {
  const source = await readFile(new URL("../app/growth/marketing-content-studio.tsx", import.meta.url), "utf8");
  assert.match(source, /const \[savingDraft, setSavingDraft\] = useState\(false\)/);
  assert.match(source, /if \(!result\.trim\(\) \|\| savingDraft\) return/);
  assert.match(source, /setSavingDraft\(true\)/);
  assert.match(source, /finally \{\s*setSavingDraft\(false\)/);
  assert.match(source, /disabled=\{savingDraft\} aria-busy=\{savingDraft\}/);
});

test("Growth Center prefers a local recovery copy over stale cloud content after a failed save", async () => {
  const source = await readFile(new URL("../app/growth/marketing-content-studio.tsx", import.meta.url), "utf8");
  assert.match(source, /Local fallback entries may be newer edits of an existing cloud draft/);
  assert.match(source, /const localIds = new Set\(local\.map\(\(draft\) => draft\.id\)\)/);
  assert.match(source, /\[\.\.\.local, \.\.\.cloud\.filter\(\(draft\) => !localIds\.has\(draft\.id\)\)\]/);
});


test("AI marketing API rejects unsupported platform values instead of silently filtering them", async () => {
  const source = await readFile(new URL("../app/api/ai/marketing-content/route.ts", import.meta.url), "utf8");
  assert.match(source, /platformsInputValid/);
  assert.match(source, /One or more selected platforms are not supported/);
  assert.match(source, /allowedPlatforms\.includes/);
});
