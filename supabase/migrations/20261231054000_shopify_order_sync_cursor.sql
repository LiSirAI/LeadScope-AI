-- Resume Shopify order imports across bounded sync requests and
-- prevent concurrent sync workers from advancing the same cursor.
alter table public.shopify_installations
  add column if not exists order_sync_cursor text,
  add column if not exists order_sync_lock_until timestamptz;
