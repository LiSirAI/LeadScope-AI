-- Keep store references tenant-consistent when workspace members edit records.
-- The INSERT policies already enforce these relationships; UPDATE must do so too.
DROP POLICY IF EXISTS "workspace members update campaigns" ON public.campaigns;
CREATE POLICY "workspace members update campaigns"
ON public.campaigns
FOR UPDATE
TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.tenant_members tm
    WHERE tm.tenant_id = campaigns.tenant_id
      AND tm.user_id = (SELECT auth.uid())
      AND tm.role IN ('owner', 'admin', 'sales')
  )
)
WITH CHECK (
  EXISTS (
    SELECT 1 FROM public.tenant_members tm
    WHERE tm.tenant_id = campaigns.tenant_id
      AND tm.user_id = (SELECT auth.uid())
      AND tm.role IN ('owner', 'admin', 'sales')
  )
  AND EXISTS (
    SELECT 1 FROM public.stores s
    WHERE s.id = campaigns.store_id
      AND s.tenant_id = campaigns.tenant_id
  )
);

DROP POLICY IF EXISTS "members update leads" ON public.leads;
CREATE POLICY "members update leads"
ON public.leads
FOR UPDATE
TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.tenant_members tm
    WHERE tm.tenant_id = leads.tenant_id
      AND tm.user_id = (SELECT auth.uid())
      AND tm.role IN ('owner', 'admin')
  )
)
WITH CHECK (
  EXISTS (
    SELECT 1 FROM public.tenant_members tm
    WHERE tm.tenant_id = leads.tenant_id
      AND tm.user_id = (SELECT auth.uid())
      AND tm.role IN ('owner', 'admin')
  )
  AND EXISTS (
    SELECT 1 FROM public.stores s
    WHERE s.id = leads.store_id
      AND s.tenant_id = leads.tenant_id
  )
);

DROP POLICY IF EXISTS "workspace members update tracking sources" ON public.tracking_sources;
CREATE POLICY "workspace members update tracking sources"
ON public.tracking_sources
FOR UPDATE
TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.tenant_members tm
    WHERE tm.tenant_id = tracking_sources.tenant_id
      AND tm.user_id = (SELECT auth.uid())
      AND tm.role IN ('owner', 'admin', 'sales')
  )
)
WITH CHECK (
  EXISTS (
    SELECT 1 FROM public.tenant_members tm
    WHERE tm.tenant_id = tracking_sources.tenant_id
      AND tm.user_id = (SELECT auth.uid())
      AND tm.role IN ('owner', 'admin', 'sales')
  )
  AND EXISTS (
    SELECT 1 FROM public.stores s
    WHERE s.id = tracking_sources.store_id
      AND s.tenant_id = tracking_sources.tenant_id
  )
);
