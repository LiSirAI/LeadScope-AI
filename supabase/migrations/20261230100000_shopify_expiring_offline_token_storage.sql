-- Shopify expiring offline token lifecycle (access token + rotating refresh token).
alter table public.shopify_installations
  add column if not exists encrypted_refresh_token text,
  add column if not exists access_token_expires_at timestamptz,
  add column if not exists refresh_token_expires_at timestamptz,
  add column if not exists refresh_lock_until timestamptz;

comment on column public.shopify_installations.encrypted_refresh_token is
  'AES-256-GCM encrypted Shopify expiring offline refresh token; never expose to clients.';
comment on column public.shopify_installations.access_token_expires_at is
  'Expiry timestamp returned by Shopify for the encrypted offline access token.';
comment on column public.shopify_installations.refresh_token_expires_at is
  'Expiry timestamp returned by Shopify for the encrypted refresh token.';
comment on column public.shopify_installations.refresh_lock_until is
  'Short-lived server-side lease preventing concurrent refresh-token rotation.';
