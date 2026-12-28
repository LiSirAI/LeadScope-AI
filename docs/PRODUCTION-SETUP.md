# LeadScope AI production setup checklist

This repository contains the SaaS foundation and website tracking/CRM code. It is **not yet a Shopify App Store-ready application**. Shopify OAuth, embedded App Bridge UI, order webhooks, billing, privacy webhooks, and App Store review preparation are still separate implementation work.

## Required Netlify environment variables

Keep server secrets private. Never prefix a secret with `NEXT_PUBLIC_`.

| Variable | Type | Purpose |
| --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Public | Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Public | Supabase publishable key |
| `NEXT_PUBLIC_SITE_URL` | Public | Deployed LeadScope app URL |
| `SUPABASE_SERVICE_ROLE_KEY` | Secret | Server-only access for protected ingestion RPCs |
| `LEADSCOPE_RATE_LIMIT_SECRET` | Secret | Random secret of at least 32 characters used to HMAC client IPs |
| `TURNSTILE_SECRET_KEY` | Secret | Cloudflare Turnstile server verification key |
| `NEXT_PUBLIC_TURNSTILE_SITE_KEY` | Public | Cloudflare Turnstile widget site key |

The lead-capture and tracking endpoints fail closed with HTTP 503 until the server secrets are configured. The service-role key must only be stored in Netlify's server environment; it must never be exposed in browser code, HTML, logs, or a public repository.

## Database updates

1. Re-run the updated `supabase/phase3_event_collection.sql` in Supabase SQL Editor. It replaces the tracking RPC and restricts execution to the server role. The API route now calls it with the server-only service-role key.
2. Run the complete `supabase/phase5_lead_crm.sql` migration. It is designed to be re-runnable and includes lead capture, CRM permissions, personal-data erasure, visitor erasure, and per-website analytics retention.
3. Enable Supabase Cron (`pg_cron`) in Database → Extensions, then schedule the retention purge once:

```sql
select cron.schedule(
  'leadscope-analytics-retention-daily',
  '0 3 * * *',
  $$select public.purge_expired_analytics_data();$$
);
```

The default analytics retention is 180 days per website and can be changed to 30–730 days by a workspace owner/admin in Privacy controls. The scheduled job removes old analytics events, sessions, visitor identifiers, and expired rate-limit rows. CRM personal data is erased separately from the Leads & CRM page; non-identifying conversion totals are retained.

## Cloudflare Turnstile

Create a Turnstile widget and set both Turnstile variables above. Add each merchant website hostname that will embed the lead form to the widget's allowed hostnames. The Website Sources page generates a form example with the widget and includes its public site key. The server verifies each token with Cloudflare and checks that the verified hostname matches the request origin.

## Verification and release

- GitHub Actions runs ESLint, TypeScript, and a production Next.js build.
- A successful GitHub check does not prove that Supabase migrations, Netlify environment variables, browser tracking, or external merchant integrations are configured correctly.
- After changing server environment variables, redeploy the site. Production deployment may remain paused while the Netlify team's operational-credit limit is exhausted.
- Before enabling tracking on a real website, connect both Accept and Reject actions to its actual consent manager and update the website's privacy/cookie disclosures. The tracking script does not itself make a site GDPR/ePrivacy compliant.
- Do not use this product to collect health records, insurance application details, payment-card data, or sensitive gambling/customer information.
- Before Shopify release, implement and test Shopify OAuth, HMAC verification, webhook idempotency, uninstall cleanup, customer data request/redact and shop redact webhooks, least-privilege scopes, billing, protected customer data requirements, embedded app UX, and the App Store review process.
