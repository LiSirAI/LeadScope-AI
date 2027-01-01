-- Persist only allowlisted, non-sensitive webhook processing classifications.
-- Never store raw Shopify payloads, exception messages, tokens, or customer data.
alter table public.shopify_webhook_events
  add column if not exists processing_error_code text;

alter table public.shopify_webhook_events
  drop constraint if exists shopify_webhook_events_processing_error_code_check;

alter table public.shopify_webhook_events
  add constraint shopify_webhook_events_processing_error_code_check
  check (processing_error_code is null or processing_error_code in (
    'processing_error',
    'quota_limit_reached',
    'unsupported_topic'
  ));
