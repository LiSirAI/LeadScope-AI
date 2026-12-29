# LeadScope AI production setup checklist

This repository contains the SaaS foundation and website tracking/CRM code. It is **not yet a Shopify App Store-ready application**. Shopify OAuth, embedded App Bridge UI, order webhooks, billing, privacy webhooks, and App Store review preparation are still separate implementation work.

## Required Netlify environment variables

Keep server secrets private. Never prefix a secret with `NEXT_PUBLIC_`.

| Variable | Type | Purpose |
| --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Public | Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Public | Supabase publishable key |
| `NEXT_PUBLIC_SITE_URL` | Public | Deployed LeadScope app URL |\n| `OPENAI_API_KEY` | Secret, optional until AI is enabled | Server-only key for on-demand aggregate AI insights |\n| `OPENAI_MODEL` | Server setting, optional | OpenAI model name; defaults to `gpt-4.1-mini` |
| `SUPABASE_SERVICE_ROLE_KEY` | Secret | Server-only access for protected ingestion RPCs |
| `LEADSCOPE_RATE_LIMIT_SECRET` | Secret | Random secret of at least 32 characters used to HMAC client IPs |
| `TURNSTILE_SECRET_KEY` | Secret | Cloudflare Turnstile server verification key |
| `NEXT_PUBLIC_TURNSTILE_SITE_KEY` | Public | Cloudflare Turnstile widget site key |

The lead-capture and tracking endpoints fail closed with HTTP 503 until the server secrets are configured. The service-role key must only be stored in Netlify's server environment; it must never be exposed in browser code, HTML, logs, or a public repository.

## Database migrations and retention

The connected Supabase project has already received the Phase 2, 3, 5, 6, 7, and 8 database changes, and the retention cron job is active. **Do not paste these migrations into the existing production project again just because this document is being read.** The SQL files are kept in `supabase/` for version control and fresh-environment recovery.

For a new Supabase project, apply the migrations in dependency order after reviewing the schema and project settings:

1. `supabase/schema.sql`
2. `supabase/phase2_auth_workspace.sql`
3. `supabase/phase3_event_collection.sql`
4. `supabase/phase5_lead_crm.sql`
5. `supabase/phase6_database_hardening.sql`
6. `supabase/phase7_active_session_time.sql`
7. `supabase/phase8_consent_withdrawal.sql`

The existing project runs the daily retention job named `leadscope-analytics-retention` at 03:15 UTC. Before creating or changing a cron job, inspect `cron.job` and avoid creating a duplicate. The job calls `public.purge_expired_analytics_data()` and deletes visitor-level analytics according to each website's retention setting (30–730 days; default 180 days). CRM personal data is erased separately; non-identifying conversion totals are retained.

## AI insights\n\nThe Analytics page includes an on-demand AI report in English, German, or Simplified Chinese. It sends only aggregate session, event, lead, and conversion counts for the last 14 days; it does not send contact details or message contents. AI reports remain unavailable until the server-only `OPENAI_API_KEY` is configured. A per-user database throttle limits report requests to one per 60 seconds. Never expose the API key with a `NEXT_PUBLIC_` prefix.\n\n## Cloudflare Turnstile

Create a Turnstile widget and set both Turnstile variables above. Add each merchant website hostname that will embed the lead form to the widget's allowed hostnames. The Website Sources page generates a form example with the widget and includes its public site key. The server verifies each token with Cloudflare and checks that the verified hostname matches the request origin.

## Verification and release

- GitHub Actions runs ESLint, TypeScript, and a production Next.js build.
- A successful GitHub check does not prove that Supabase migrations, Netlify environment variables, browser tracking, or external merchant integrations are configured correctly.
- After changing server environment variables, redeploy the site. Production deployment may remain paused while the Netlify team's operational-credit limit is exhausted.
- Before enabling tracking on a real website, connect both Accept and Reject actions to its actual consent manager and update the website's privacy/cookie disclosures. The tracking script does not itself make a site GDPR/ePrivacy compliant.
- Do not use this product to collect health records, insurance application details, payment-card data, or sensitive gambling/customer information.
- Before Shopify release, implement and test Shopify OAuth, HMAC verification, webhook idempotency, uninstall cleanup, customer data request/redact and shop redact webhooks, least-privilege scopes, billing, protected customer data requirements, embedded app UX, and the App Store review process.
