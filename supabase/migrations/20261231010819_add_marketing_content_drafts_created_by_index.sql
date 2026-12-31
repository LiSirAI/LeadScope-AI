-- Index the author foreign key to keep user deletion and author lookups efficient.
create index if not exists marketing_content_drafts_created_by_idx
  on public.marketing_content_drafts (created_by);
