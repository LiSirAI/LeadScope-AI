# Shopify development app configuration

This guide configures the app-level privacy webhooks for the current developer-preview integration.

## Why this configuration is required

Shopify App Store apps must subscribe to three app-level compliance topics: `customers/data_request`, `customers/redact` and `shop/redact`. Shopify explicitly does not support creating these compliance subscriptions through shop-specific Admin GraphQL webhook mutations. They must be configured in Shopify Dev Dashboard or in the app's `shopify.app.toml` file. See the [Shopify app configuration reference](https://shopify.dev/docs/apps/build/cli-for-apps/app-configuration), [webhook subscription guide](https://shopify.dev/docs/apps/build/webhooks/subscribe) and [privacy law compliance guide](https://shopify.dev/docs/apps/build/compliance/privacy-law-compliance).

## Development-only configuration template

1. Copy `shopify.app.development.toml.example` to `shopify.app.toml` in the repository root.
2. Replace `REPLACE_WITH_SHOPIFY_DEV_DASHBOARD_CLIENT_ID` with the app's Client ID from Shopify Dev Dashboard.
3. Replace `https://YOUR_CLOUDFLARE_WORKER_HOST` with the exact deployed HTTPS Worker URL. Do not include a trailing slash.
4. Keep `embedded = false` and `use_legacy_install_flow = true` only for the existing controlled developer-preview flow. This is not the final public App Store configuration.
5. From the repository root on Windows, run:

```powershell
shopify app config link
shopify app deploy
```

If `shopify app config link` asks which app to link, choose the existing LeadScope AI development app. Review the diff/confirmation Shopify CLI shows before deploying.

## What this deploys

- API version `2026-10` for app-level webhook payloads.
- Mandatory compliance subscriptions delivered to `/api/shopify/webhooks`.
- The current minimal `read_orders` scope.
- The current developer-preview OAuth callback.

The app's existing OAuth callback continues to register shop-specific `orders/create`, `orders/updated` and `app/uninstalled` subscriptions. The configuration template above deliberately adds only the app-level compliance topics to avoid registering duplicate order events.

## Verify after deploy

In Shopify Dev Dashboard, open the LeadScope AI app's version/configuration and confirm that all three compliance topics are present and point to the deployed Worker host. Then install/reinstall the app on the development store and verify webhook deliveries in Shopify's webhook delivery logs. Only after all three topics are visibly present in the deployed app version, set the runtime variable `SHOPIFY_COMPLIANCE_WEBHOOKS_CONFIGURED=true` so the Sources page records the operator's verification. This flag is a display marker, not a technical probe. Do not send test or destructive redaction payloads to a production store.

## Public release is still blocked

Do not treat this development template as a public release configuration. Before App Store submission, the app still needs Shopify-managed installation, embedded Admin UI using the current App Bridge, session-token verification on authenticated requests, production app URL and redirect settings, public App Pricing configuration, and complete development-store end-to-end testing. The production config must set `embedded = true` and use Shopify's managed installation flow after that implementation is ready.
