-- Resume Shopify order imports across bounded sync requests.
-- The cursor is advanced only after a complete page has been persisted.
alter table public.shopify_installations
  add column if not exists order_sync_cursor text;
