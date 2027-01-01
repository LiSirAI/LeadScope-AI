# Shopify development app configuration

This guide configures the app-level privacy webhooks for the current developer-preview integration.

## Why this configuration is required

Shopify App Store apps must subscribe to three app-level compliance topics: `customers/data_request`, `customers/redact` and `shop/redact`. Shopify explicitly does not support creating these compliance subscriptions through shop-specific Admin GraphQL webhook mutations. They must be configured in Shopify Dev Dashboard or in the app's `shopify.app.toml` file. See the [Shopify app configuration reference](https://shopify.dev/docs/apps/build/cli-for-apps/app-configuration), [webhook subscription guide](https://shopify.dev/docs/apps/build/webhooks/subscribe) and [privacy law compliance guide](https://shopify.dev/docs/apps/build/compliance/privacy-law-compliance).

## Development-only configuration template

1. Open the existing `shopify.app.toml` in the repository root; do not copy a template or create a second app configuration file.
2. Verify that `client_id` matches the LeadScope AI app in Shopify Dev Dashboard. Keep the existing app identity; do not replace it with a new app ID.
3. Verify that `application_url` and `auth.redirect_urls` match the currently deployed HTTPS Worker URL and OAuth callback. Do not include a trailing slash in the host.
4. Confirm that `[webhooks]` retains API version `2026-10` and the `[[webhooks.subscriptions]]` entry with all three `compliance_topics` pointing to `/api/shopify/webhooks`.
5. Keep `embedded = false` and `use_legacy_install_flow = true` only for the existing controlled developer-preview flow. This is not the final public App Store configuration.
6. From the repository root on Windows, run:

```powershell
shopify app config link
shopify app deploy
```

If `shopify app config link` asks which app to link, choose the existing LeadScope AI development app. Review the diff/confirmation Shopify CLI shows before deploying. Do not accept a newly generated configuration that changes the existing app identity or drops the compliance topics.

## What this deploys

- API version `2026-10` for app-level webhook payloads.
- Mandatory compliance subscriptions delivered to `/api/shopify/webhooks`.
- The current minimal `read_orders` scope.
- The current developer-preview OAuth callback.

The app's existing OAuth callback continues to register shop-specific `orders/create`, `orders/updated` and `app/uninstalled` subscriptions. The existing root configuration declares the app-level compliance topics separately. Do not add `customers/data_request`, `customers/redact` or `shop/redact` to `lib/shopify/webhooks.ts`: Shopify does not support creating compliance subscriptions through shop-specific Admin GraphQL mutations.

## Verify after deploy

In Shopify Dev Dashboard, open the LeadScope AI app's version/configuration and confirm that all three compliance topics are present and point to the deployed Worker host. Then install/reinstall the app on the development store and verify webhook deliveries in Shopify's webhook delivery logs. Only after all three topics are visibly present in the deployed app version, set the runtime variable `SHOPIFY_COMPLIANCE_WEBHOOKS_CONFIGURED=true` so the Sources page records the operator's verification. This flag is a display marker, not a technical probe. Do not send test or destructive redaction payloads to a production store.

## Public release is still blocked

Do not treat this development template as a public release configuration. Before App Store submission, the app still needs Shopify-managed installation, embedded Admin UI using the current App Bridge, session-token verification on authenticated requests, production app URL and redirect settings, public App Pricing configuration, and complete development-store end-to-end testing. The production config must set `embedded = true` and use Shopify's managed installation flow after that implementation is ready.
