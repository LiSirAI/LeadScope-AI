alter table public.shopify_installations
  add column if not exists shopify_shop_gid text,
  add column if not exists store_handle text;
create unique index if not exists idx_shopify_installations_shop_gid
  on public.shopify_installations(shopify_shop_gid) where shopify_shop_gid is not null;

alter table public.shopify_billing_subscriptions
  add column if not exists plan_handle text,
  add column if not exists billing_period text,
  add column if not exists current_period_start timestamptz,
  add column if not exists trial_ends_at timestamptz,
  add column if not exists cancel_at_end_of_cycle boolean not null default false;