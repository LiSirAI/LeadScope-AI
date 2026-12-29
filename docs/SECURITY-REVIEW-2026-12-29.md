# Supabase security review — 29 December 2026

This is a read-only review of the connected LeadScope AI production Supabase project. No production data was modified by this review.

## Verified

- Project status: `ACTIVE_HEALTHY`; PostgreSQL 17.
- Migration ledger reaches `phase19_atomic_webhook_claims`.
- Every ordinary table in the `public` schema has Row Level Security enabled. The read-only catalog query returned no public tables with RLS disabled.
- Six sensitive operational tables have RLS enabled and no client policies: `ai_insight_request_limits`, `lead_capture_limits`, `shopify_installations`, `shopify_webhook_events`, `stripe_webhook_events` and `tracking_rate_limits`. Catalog privilege checks confirmed that neither `anon` nor `authenticated` has SELECT or INSERT access to these tables; `service_role` does.
- All inspected `SECURITY DEFINER` functions in `public` have EXECUTE revoked from both `anon` and `authenticated` roles.
- Supabase health and performance issue checks returned no warning-level findings.
- Shopify order and webhook processing tables are protected from direct client access; the app uses server-side service-role operations.

## Remaining warning

- Supabase Auth leaked-password protection is disabled. The connected Supabase organization is currently on the Free plan; Supabase documents this feature as available on Pro and above. It therefore cannot be enabled on the current plan. This is an account/plan limitation, not a SQL schema defect. If the project is later upgraded, enable **Leaked password protection** in Supabase Dashboard → Authentication → Security and rerun the security advisor. See the [Supabase password security guide](https://supabase.com/docs/guides/auth/password-security#password-strength-and-leaked-password-protection).

## Informational findings

- The advisor lists six RLS-enabled, policy-free operational tables. This is intentional for the current design only because the explicit privilege checks show client roles have no table access and service-role access remains available. Recheck these ACLs whenever migrations change.
- The advisor lists indexes as unused. The project is new and has little or no production traffic, so do not drop those indexes based on this early signal alone.

## Reproducibility caveat

The live project includes intervening hardening migrations beyond the SQL files currently tracked in `supabase/`. The repository must retain the full migration source history or a reviewed schema baseline before it can be considered a clean-room reproducible database setup. Do not reset or rebuild the production database from the partial file list.

## Scope and limitations

This review checked database RLS flags, selected role grants, public-schema security-definer function execution grants, migration ledger, and Supabase issue checks. It did not perform penetration testing, credential rotation, auth flow testing, or legal compliance certification.
