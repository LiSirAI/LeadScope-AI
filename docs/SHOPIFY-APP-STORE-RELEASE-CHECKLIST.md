# Shopify App Store release checklist

## Implemented in the current repository

- Shopify authorization-code OAuth developer-preview flow with random state, callback HMAC verification, timestamp checks and authenticated workspace authorization.
- Offline access tokens encrypted with AES-256-GCM before database storage.
- GraphQL Admin API order import using a minimal aggregate field selection; no customer contact/address fields are requested or stored.
- HMAC verification over the raw webhook body using constant-time comparison.
- Webhook delivery deduplication and retry handling for failed deliveries.
- App uninstall and shop redaction cleanup.
- Customer data request/redaction handlers; LeadScope does not persist Shopify customer PII.
- Shopify App Pricing hosted plan selection redirect, canonical Partner API `activeSubscription` status checks, and Partner API deferred cancellation.
- Per-store Shopify subscription plan quotas.

## Still required before public App Store submission

1. **Embedded Shopify Admin experience:** a strict Shopify App Bridge ID-token verifier and regression tests now exist in `lib/shopify/id-token.ts`. Still required: load the current App Bridge script in the embedded app, complete Shopify-managed installation and token exchange, bind the Shopify staff/store identity to a LeadScope workspace, and enforce verified ID tokens on every embedded-app backend request. The current SaaS sign-in and standalone OAuth developer-preview flow are not a replacement for the required embedded merchant experience.
2. **Shopify-initiated installation:** replace the developer-preview form that asks for a `myshopify.com` domain. Installation must start from a Shopify-owned surface; do not ask merchants to type their shop domain during installation or configuration.
3. **Mandatory compliance webhooks:** configure `customers/data_request`, `customers/redact`, and `shop/redact` in the Shopify Dev Dashboard or app configuration file. Do not rely solely on shop-specific GraphQL webhook registration for these app-level compliance subscriptions.
4. **Shopify Dev Dashboard and Partner Dashboard:** configure the production app URL, exact OAuth redirect URL, webhook destination, least-privilege scopes and production API version. Configure Shopify App Pricing plans and welcome links in the Partner Dashboard; create a Partner API client with Manage apps and View financials permissions, then set the Partner ID, app GID, token and plan handles in the server environment. `activeSubscription` is the canonical paid-plan check and is available only for public apps.
5. **Protected customer data:** Shopify classifies the Admin GraphQL `Order` object as protected customer data. Complete the required protected-customer-data review before public distribution, even though LeadScope only requests non-contact order fields. `read_orders` covers the last 60 days; request `read_all_orders` only if historical order analytics are essential and only after Shopify approval.
6. **Billing review:** use Shopify App Pricing for all new public Shopify app charges. Do not call the legacy Admin API `appSubscriptionCreate` mutation for a new public listing. Stripe checkout is only for the independent LeadScope SaaS product, not for Shopify App Store app charges.
7. **Real store tests:** test new install, reinstall, permission changes, order creation/update, manual backfill, subscription approval, upgrade, cancellation, app uninstall, customer data request/redaction and shop redaction on a Shopify development store.
8. **Release review:** public localized `/legal/privacy` and `/legal/terms` pages have been added as drafts. Before launch, replace all legal-entity/contact/jurisdiction placeholders, confirm the production provider list, retention and cookie disclosures, and obtain legal review. Complete Shopify's App Store listing, support/contact details, data retention disclosure, screenshots, setup instructions, language claims and automated review checks.

A successful Next.js build does not certify Shopify App Store compliance. Do not submit the app until every required item above has been verified on a real development store and the Shopify review process has passed.
