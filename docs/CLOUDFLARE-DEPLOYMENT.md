# LeadScope AI — Cloudflare Workers deployment

This repository is a Next.js 15 App Router application with server-rendered pages, Route Handlers, Supabase SSR authentication, webhooks and server-only secrets. Deploy it as a **Cloudflare Worker using the OpenNext adapter**, not as a static Pages site.

Cloudflare's current Next.js guide recommends vinext for new projects. This project is an existing Next.js 15 application; OpenNext is the lower-risk migration path because it adapts the existing Next.js build and supports App Router, Route Handlers, SSR, Server Actions and middleware. Re-evaluate vinext after running its compatibility checks and end-to-end tests.

## Files added

- `wrangler.jsonc`: Worker entry point, compatibility flags, assets and self-service binding.
- `open-next.config.ts`: OpenNext Cloudflare adapter configuration.
- `.dev.vars.example`: local-only environment variable template (copy to `.dev.vars`; never commit real secrets).
- `package.json`: `cf:build`, `cf:preview`, `cf:deploy`, `cf:typegen` scripts.

The current app keeps its normal `next dev`, `next build`, lint and TypeScript scripts. The Cloudflare build is a separate path.

## Deploy through Cloudflare Workers Builds (recommended; no local computer required)

1. Sign in to the Cloudflare dashboard: https://dash.cloudflare.com/
2. Open **Workers & Pages** → **Create application** → **Connect to Git** / **GitHub**.
3. Authorize Cloudflare to access the GitHub account and select `LiSirAI/LeadScope-AI`.
4. Select branch `main`. Worker name must be exactly `leadscope-ai` (it must match `wrangler.jsonc`).
5. Configure:
   - Root directory: repository root (leave blank).
   - Build command: `npm run cf:build`
   - Deploy command: `npx wrangler deploy`
   - Preview command: leave default initially, or use `npx wrangler versions upload` only after preview configuration is understood.
6. Save and deploy. Cloudflare creates a `*.workers.dev` address. Do not change DNS or shut down the Netlify site yet.
7. In the new Worker, open **Settings → Variables and Secrets** and add the runtime variables/secrets below. Use the **Secret** type for every secret.
8. Open **Settings → Build → Build variables and secrets**. Add the build-time variables below. Cloudflare explicitly separates build-time variables from Worker runtime variables: values set in one place are not automatically available in the other.
9. Once the first deployment is healthy, set `NEXT_PUBLIC_SITE_URL` to the actual `workers.dev` URL in both build-time and runtime settings, then redeploy.
10. Test signup, email verification, login, password reset, dashboard, analytics, lead capture, CSV export, Stripe webhook, Shopify OAuth callback, Shopify webhooks and consent withdrawal on the Cloudflare URL.
11. Only after tests pass, configure the custom domain in **Workers & Pages → your Worker → Settings → Domains & Routes → Add Custom Domain**. Update the Supabase Auth Site URL and Redirect URLs to the new domain, and update Stripe/Shopify webhook and OAuth callback URLs. Keep Netlify live until the domain cutover has been verified.

## Build-time variables

Add these in **Worker → Settings → Build → Build variables and secrets**. The public variables are needed at build time because Next.js can inline `NEXT_PUBLIC_*` values into browser assets.

- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`
- `NEXT_PUBLIC_SITE_URL`
- `NEXT_PUBLIC_TURNSTILE_SITE_KEY` (public key rendered by the browser)

If a build-time static generation step requires another variable, add only the exact variable required by the build. Do not put production service-role, payment or provider secrets into build variables unless a build step demonstrably needs them.

## Worker runtime variables and secrets

Add these under **Worker → Settings → Variables and Secrets**. Runtime values are separate from Workers Builds build variables.

Public/runtime text variables:
- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`
- `NEXT_PUBLIC_SITE_URL`
- `NEXT_PUBLIC_TURNSTILE_SITE_KEY`
- `OPENAI_MODEL` (optional; defaults to `gpt-4.1-mini`)
- `SHOPIFY_API_KEY` (Shopify app client ID)
- `SHOPIFY_API_VERSION` (optional; defaults to `2026-10`)
- `SHOPIFY_COMPLIANCE_WEBHOOKS_CONFIGURED` (optional; set to `true` only after verifying all three app-level compliance webhook topics in Shopify Dev Dashboard)
- `SHOPIFY_SCOPES` (optional; defaults to `read_orders`)
- `SHOPIFY_PARTNER_API_VERSION` (optional; defaults to `2026-10`)
- `SHOPIFY_PARTNER_ID`
- `SHOPIFY_APP_GID`
- `SHOPIFY_APP_HANDLE`
- `SHOPIFY_PLAN_HANDLE_STARTER`
- `SHOPIFY_PLAN_HANDLE_GROWTH`
- `SHOPIFY_PLAN_HANDLE_SCALE`
- `STRIPE_PRICE_STARTER`
- `STRIPE_PRICE_GROWTH`
- `STRIPE_PRICE_SCALE`

Secrets (use Secret type):
- `SUPABASE_SERVICE_ROLE_KEY`
- `LEADSCOPE_RATE_LIMIT_SECRET` (at least 32 random characters)
- `TURNSTILE_SECRET_KEY`
- `OPENAI_API_KEY`
- `STRIPE_SECRET_KEY`
- `STRIPE_WEBHOOK_SECRET`
- `SHOPIFY_API_SECRET`
- `SHOPIFY_TOKEN_ENCRYPTION_KEY`
- `SHOPIFY_PARTNER_API_TOKEN`

Some values are optional until their feature is enabled. Never put secrets in GitHub source files, `.env.example`, `wrangler.jsonc`, screenshots, or chat messages. Do not reuse the example placeholders.

## Supabase and third-party callback updates

After the Cloudflare URL is known, update Supabase → Authentication → URL Configuration:
- Site URL: the new production URL.
- Redirect URL: `https://YOUR_CLOUDFLARE_HOST/auth/callback`.

Also update:
- Stripe webhook endpoint to `https://YOUR_CLOUDFLARE_HOST/api/billing/webhook` (use the actual route configured in this repository).
- Shopify app URL and OAuth redirect URL to the Cloudflare host.
- Shopify webhook destination to `https://YOUR_CLOUDFLARE_HOST/api/shopify/webhooks`.
- Cloudflare Turnstile allowed hostnames to include the new host.

Do not change any callback until the final Worker hostname is known. Do not remove the old Netlify URL until the new site passes the acceptance checks.

## Runtime limits and cost

Cloudflare Workers Free currently includes 100,000 requests/day but limits CPU time to 10 ms per invocation. Server-rendered Next.js requests can exceed that CPU budget. For a production SaaS with SSR and authenticated routes, plan for the Workers Paid minimum (currently US$5/month) unless real Cloudflare runtime tests show the Free limit is sufficient. Usage above included allowances can add charges; configure spending alerts/limits.

## Acceptance checks before cutover

- [ ] Cloudflare Workers build completes.
- [ ] Worker responds on its `workers.dev` URL.
- [ ] `https://YOUR_CLOUDFLARE_HOST/api/health` returns HTTP 200 and `supabasePublicConfig: true` (the endpoint reveals configuration presence only, never credentials).
- [ ] Signup and login work.
- [ ] Email verification and password reset return to Cloudflare.
- [ ] Dashboard and analytics load with real Supabase data.
- [ ] Website tracking and consent withdrawal work.
- [ ] Lead capture and CSV export work.
- [ ] Stripe checkout, portal and webhook reconciliation work in test mode.
- [ ] Shopify install, OAuth callback, order webhook and uninstall work on a development store.
- [ ] No server secrets appear in client bundles or logs.
- [ ] Custom domain, TLS and all provider callbacks are verified.

## Rollback

Keep the Netlify deployment and its domain configuration until Cloudflare passes the acceptance checks. If Cloudflare fails, point the domain back to the previous working deployment and restore the old Supabase/Stripe/Shopify callback URLs. Do not delete the Netlify site during migration.
