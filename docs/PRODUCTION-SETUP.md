# LeadScope AI production setup checklist

This repository contains the SaaS foundation, website tracking/CRM, Shopify OAuth and order-sync integration, Stripe subscription billing, team access controls, and privacy webhook handlers. It is **not yet a Shopify App Store-ready application**; external credentials, merchant approval, App Bridge integration where required, policy review, and live testing remain release prerequisites.

## Required production environment variables

Keep server secrets private. Never prefix a secret with `NEXT_PUBLIC_`.

| Variable | Type | Purpose |
| --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Public | Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Public | Supabase publishable key |
| `NEXT_PUBLIC_SITE_URL` | Public | Deployed LeadScope app URL |
| `OPENAI_API_KEY` | Secret, optional until AI is enabled | Server-only key for on-demand aggregate AI insights |
| `OPENAI_MODEL` | Server setting, optional | OpenAI model name; defaults to `gpt-4.1-mini` |
| `SHOPIFY_API_KEY` | Public app identifier, server setting | Shopify Dev Dashboard client ID |
| `SHOPIFY_API_SECRET` | Secret | Shopify OAuth and webhook HMAC secret |
| `SHOPIFY_TOKEN_ENCRYPTION_KEY` | Secret | Base64-encoded 32-byte AES-256-GCM key for offline tokens |
| `SHOPIFY_API_VERSION` | Server setting, optional | Shopify Admin GraphQL API version; defaults to `2026-10` |
| `SHOPIFY_COMPLIANCE_WEBHOOKS_CONFIGURED` | Server setting, optional | Set to `true` only after all three app-level privacy webhooks are deployed and verified in Shopify Dev Dashboard; controls the Sources-page status label only |
| `SHOPIFY_SCOPES` | Server setting, optional | Least-privilege scopes; defaults to `read_orders` |
| `SHOPIFY_APP_HANDLE` | Server setting | Public Shopify App Store handle used for the hosted plan page |
| `SHOPIFY_PARTNER_ID` | Server setting | Numeric Partner Dashboard organization ID |
| `SHOPIFY_APP_GID` | Server setting | Shopify global app ID, e.g. `gid://shopify/App/...` |
| `SHOPIFY_PARTNER_API_TOKEN` | Secret | Partner API client token with Manage apps and View financials permissions |
| `SHOPIFY_PARTNER_API_VERSION` | Server setting, optional | Partner API version; defaults to `2026-10` |
| `SHOPIFY_PLAN_HANDLE_STARTER` | Server setting | Exact Starter plan handle configured in Shopify App Pricing |
| `SHOPIFY_PLAN_HANDLE_GROWTH` | Server setting | Exact Growth plan handle configured in Shopify App Pricing |
| `SHOPIFY_PLAN_HANDLE_SCALE` | Server setting | Exact Scale plan handle configured in Shopify App Pricing |
| `STRIPE_SECRET_KEY` | Secret | Stripe Checkout and Billing Portal API key |
| `STRIPE_WEBHOOK_SECRET` | Secret | Stripe webhook signing secret |
| `STRIPE_PRICE_STARTER` | Server setting | Stripe recurring Price ID for Starter |
| `STRIPE_PRICE_GROWTH` | Server setting | Stripe recurring Price ID for Growth |
| `STRIPE_PRICE_SCALE` | Server setting | Stripe recurring Price ID for Scale |
| `SUPABASE_SERVICE_ROLE_KEY` | Secret | Server-only access for protected ingestion RPCs |
| `LEADSCOPE_RATE_LIMIT_SECRET` | Secret | Random secret of at least 32 characters used to HMAC client IPs |
| `TURNSTILE_SECRET_KEY` | Secret | Cloudflare Turnstile server verification key |
| `NEXT_PUBLIC_TURNSTILE_SITE_KEY` | Public | Cloudflare Turnstile widget site key |

The lead-capture and tracking endpoints use the hosting edge's trusted client-IP header (`CF-Connecting-IP` on Cloudflare, with the Netlify header retained only for rollback) and fail closed with HTTP 503 until the server secrets are configured. The service-role key must only be stored as a server-side runtime secret (Cloudflare Worker secret or Netlify server environment); it must never be exposed in browser code, HTML, logs, or a public repository.

## Database migrations and retention

The connected production Supabase project was inspected on 2 January 2027. Its live migration ledger contains 43 applied migration records; the latest is `20270101125842_retry_quota_blocked_shopify_webhooks` (1 January 2027). The applied history includes the Phase 2–19 application changes plus subsequent security/RLS hardening, service-role ACL corrections, retention scheduling, webhook retry handling and policy optimizations. The tracked `supabase/` directory does not yet contain source SQL for every migration recorded in the live ledger. The tracked SQL files are not, by themselves, a complete reproducible fresh-project migration bundle; export and version the missing migration SQL before attempting a clean-room restore. The daily retention cron is configured. **Do not paste migrations into the existing production project again just because this document is being read.** Important recovery caveat: the `supabase/` directory does not yet contain source SQL for every migration recorded in the live ledger. The tracked SQL files are not, by themselves, a complete reproducible fresh-project migration bundle; export and version the missing migration SQL before attempting a clean-room restore.

For a new Supabase project, apply the migrations in dependency order after reviewing the schema and project settings:

1. `supabase/schema.sql`
2. `supabase/phase2_auth_workspace.sql`
3. `supabase/phase3_event_collection.sql`
4. `supabase/phase5_lead_crm.sql`
5. `supabase/phase6_database_hardening.sql`
6. `supabase/phase7_active_session_time.sql`
7. `supabase/phase8_consent_withdrawal.sql`
8. `supabase/phase9_commercial_shopify_team.sql`
9. `supabase/phase10_ai_insight_throttle.sql`
10. `supabase/phase11_shopify_app_billing.sql`
11. `supabase/phase12_shopify_app_pricing.sql`
12. `supabase/phase13_atomic_public_ingestion_quotas.sql`
13. `supabase/phase14_atomic_shopify_order_quota.sql`

The existing project runs the daily retention job named `leadscope-analytics-retention` at 03:15 UTC. Before creating or changing a cron job, inspect `cron.job` and avoid creating a duplicate. The job calls `public.purge_expired_analytics_data()` and deletes visitor-level analytics according to each website's retention setting (30–730 days; default 180 days). CRM personal data is erased separately; non-identifying conversion totals are retained.

## AI insights

The Analytics page includes an on-demand AI report in English, German, or Simplified Chinese. It sends only aggregate session, event, lead, conversion and Shopify order counts; it does not send contact details or message contents. AI reports remain unavailable until the server-only `OPENAI_API_KEY` is configured. A per-user database throttle limits report requests to one per 60 seconds. Never expose the API key with a `NEXT_PUBLIC_` prefix.

## Growth center and AI marketing content

The Growth page combines observed workspace metrics, evidence-based action prompts and a UTM campaign-link builder. Campaign records use the existing `campaigns` table and are created through the authenticated server action; the database insert policy restricts writes to owner, admin and sales members and verifies that the store belongs to the same workspace. UTM links are attribution aids, not an ad network or a guarantee of traffic.

The AI marketing studio can draft product descriptions, SEO metadata, organic social posts and permission-based marketing emails in English, German or Simplified Chinese. It uses only the merchant-supplied product brief and does not send customer records to the model. Configure the server-only `OPENAI_API_KEY` to enable it. Requests require an authenticated workspace member, use the existing per-user 60-second AI throttle and consume one `ai_reports` quota unit. The merchant must fact-check drafts and comply with each channel's advertising, consumer-protection and consent rules before publishing or sending. The email generator does not send email or manage consent lists.

## Shopify integration

The Sources page clearly labels the current manual-domain OAuth authorization-code flow as developer-preview only. Public installation must be initiated by Shopify and must not ask merchants to type a `*.myshopify.com` domain. This is a standalone integration path for controlled development-store testing, not the public App Store installation experience. Configure this exact callback URL in the Shopify Dev Dashboard: `https://YOUR_APP_HOST/api/shopify/callback`. Configure the webhook destination as `https://YOUR_APP_HOST/api/shopify/webhooks`. Generate a random 32-byte encryption key and base64-encode it for `SHOPIFY_TOKEN_ENCRYPTION_KEY`; the app encrypts offline access tokens with AES-256-GCM before storing them.

The initial scope is `read_orders` only. Shopify limits this scope to orders created within the last 60 days. Older orders require `read_all_orders` alongside `read_orders` and Shopify approval for apps created under a Partner organization; do not request that broader scope unless historical order analytics are essential. Order sync requests only order ID, display name, timestamps, financial status and total amount/currency; customer names, email addresses, phone numbers, addresses and line-item details are not requested or stored. Shopify's Order object is classified as protected customer data, so complete the required protected-customer-data review before public distribution even though LeadScope deliberately avoids customer contact fields. The OAuth callback registers the shop-specific `orders/create`, `orders/updated` and `app/uninstalled` webhooks. Mandatory app-level compliance subscriptions (`customers/data_request`, `customers/redact` and `shop/redact`) must be configured separately in the Shopify Dev Dashboard or app configuration; the callback deliberately does not attempt to register these through shop-specific GraphQL. The Sources page therefore reports app-level compliance webhooks as pending until they are verified in the Dev Dashboard. Manual sync imports up to 500 most recent orders per run. Each LeadScope workspace supports one active Shopify store so its monthly store quota is unambiguous; use a separate workspace for each additional store.

Shopify store connection, OAuth, order sync and webhook processing are implemented as integration code, but they are not certified App Store ready. Shopify's current App Store requirements expect embedded admin UX using App Bridge/session-token authentication and prohibit asking merchants to manually enter a myshopify.com domain during installation. The current developer-preview domain form must be replaced with Shopify-initiated installation before public listing. Complete Dev Dashboard configuration, scopes approval, data-protection review, embedded app UX, and real development-store install/uninstall/privacy-webhook tests before public release.

## Shopify App Store billing

For a new public app, configure **Shopify App Pricing** plans in the Partner Dashboard listing; Shopify hosts the plan selection page and handles charges. Configure each plan's welcome link as `https://YOUR_APP_HOST/api/shopify/billing/return`; Shopify appends the `shop` and `plan_handle` parameters. The Sources page redirects merchants to the hosted plan page. LeadScope checks the canonical active plan through the Partner API `activeSubscription` query and uses the Partner API `appSubscriptionCancel` mutation for deferred cancellation. Create a Partner API client with Manage apps and View financials permissions, then configure the Partner ID, app GID, client token, app handle and exact plan handles above. The Partner API active-subscription query works only for public apps, so a live status test requires the app to be set up as a public app and the plans configured in Partner Dashboard. Do not use the legacy Admin API `appSubscriptionCreate` flow for a new public listing. Shopify-native subscription state is stored per connected shop and is used by the Shopify order-sync quota.

## Stripe billing

The Billing page provides subscription checkout and the Stripe Billing Portal for the independent LeadScope SaaS product. Create recurring Stripe Prices and configure all three Stripe Price IDs above. For Shopify App Store distribution, use Shopify App Pricing on the connected store; Stripe/off-platform billing is not used for Shopify-distributed app charges. Add `https://YOUR_APP_HOST/api/billing/webhook` as a Stripe webhook endpoint and subscribe to `checkout.session.completed`, `customer.subscription.created`, `customer.subscription.updated`, `customer.subscription.deleted`, `invoice.payment_failed`, and `invoice.paid`. Stripe signatures are verified and event IDs are persisted for idempotency. No card data is stored in LeadScope. Product quotas are enforced by the database for tracking events/sessions, lead capture, AI reports and Shopify order imports. The displayed quotas are product limits; set actual Stripe prices in your own Stripe account.

## Cloudflare Turnstile

Create a Turnstile widget and set both Turnstile variables above. Add each merchant website hostname that will embed the lead form to the widget's allowed hostnames. The Website Sources page generates a form example with the widget and includes its public site key. The server verifies each token with Cloudflare and checks that the verified hostname matches the request origin.

## Verification and release

- GitHub Actions runs ESLint, TypeScript, and a production Next.js build.
- A successful GitHub check does not prove that Supabase migrations, Netlify environment variables, browser tracking, or external merchant integrations are configured correctly.
- After changing server environment variables, redeploy the site. Production deployment may remain paused while the Netlify team's operational-credit limit is exhausted.
- Before enabling tracking on a real website, connect both Accept and Reject actions to its actual consent manager and update the website's privacy/cookie disclosures. The tracking script does not itself make a site GDPR/ePrivacy compliant.
- Do not use this product to collect health records, insurance application details, payment-card data, or sensitive gambling/customer information.
- Before Shopify release, configure the Shopify Dev Dashboard, test OAuth install/uninstall and all privacy/order webhooks on a development store, validate the embedded app experience if required by the selected distribution model, complete protected customer data review, and pass Shopify App Store review.
- Before accepting payments, configure Stripe recurring prices and webhook signing secret, then test checkout, renewal, failed payment, cancellation, and customer portal flows in Stripe test mode.
- Invite links are bearer credentials: share them only with the intended email address. They expire after seven days and are bound to the invited email when accepted.
