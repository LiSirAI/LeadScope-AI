import { createClient } from "@supabase/supabase-js";
import { getRuntimeSecret } from "@/lib/cloudflare-env";

export function createAdminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  // Cloudflare Worker secrets are request bindings; do not assume they are
  // mirrored into process.env in the OpenNext runtime.
  const key = getRuntimeSecret("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !key) throw new Error("Server-side Supabase admin configuration is missing.");
  return createClient(url, key, {
    auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false }
  });
}
