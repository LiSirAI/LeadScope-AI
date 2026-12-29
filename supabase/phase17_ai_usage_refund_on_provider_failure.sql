-- Compensate AI report quota when the upstream AI provider fails.
-- This function is restricted to the server-side service_role and does not
-- grant any additional access to anon or authenticated clients.
CREATE OR REPLACE FUNCTION public.refund_workspace_usage(
  p_tenant_id uuid,
  p_metric_key text,
  p_period_start date,
  p_quantity bigint DEFAULT 1
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
  v_updated integer;
BEGIN
  IF p_quantity < 1 OR p_quantity > 10000000 THEN
    RAISE EXCEPTION 'Invalid refund quantity';
  END IF;

  IF p_metric_key <> 'ai_reports' THEN
    RAISE EXCEPTION 'Unsupported usage refund metric';
  END IF;

  UPDATE public.workspace_usage_monthly
  SET quantity = quantity - p_quantity,
      updated_at = now()
  WHERE tenant_id = p_tenant_id
    AND period_start = p_period_start
    AND metric_key = p_metric_key
    AND quantity >= p_quantity;

  GET DIAGNOSTICS v_updated = ROW_COUNT;
  IF v_updated = 0 THEN
    RETURN false;
  END IF;

  DELETE FROM public.workspace_usage_monthly
  WHERE tenant_id = p_tenant_id
    AND period_start = p_period_start
    AND metric_key = p_metric_key
    AND quantity = 0;

  RETURN true;
END;
$function$;

REVOKE ALL ON FUNCTION public.refund_workspace_usage(uuid, text, date, bigint) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.refund_workspace_usage(uuid, text, date, bigint) TO service_role;
