import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

function csvCell(value: unknown): string {
  const text = value === null || value === undefined ? "" : String(value);
  // Prevent spreadsheet formula injection while preserving ordinary text.
  const safe = /^[=+@\\-\\t\\r]/.test(text) ? "'" + text : text;
  return '"' + safe.replace(/"/g, '""') + '"';
}

export async function GET(request: NextRequest) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Authentication required" }, { status: 401 });

  const tenantId = request.nextUrl.searchParams.get("workspace") ?? "";
  if (!/^[0-9a-f-]{36}$/i.test(tenantId)) {
    return NextResponse.json({ error: "A valid workspace is required" }, { status: 400 });
  }

  const { data: membership, error: membershipError } = await supabase
    .from("tenant_members")
    .select("tenant_id")
    .eq("tenant_id", tenantId)
    .eq("user_id", user.id)
    .maybeSingle();

  if (membershipError || !membership) {
    return NextResponse.json({ error: "Workspace access denied" }, { status: 403 });
  }

  const { data: leads, error } = await supabase
    .from("leads")
    .select("full_name,email,phone,message,source,status,created_at,updated_at")
    .eq("tenant_id", tenantId)
    .neq("status", "deleted")
    .order("created_at", { ascending: false })
    .limit(10000);

  if (error) return NextResponse.json({ error: "Could not export CRM records" }, { status: 500 });

  const header = ["Name", "Email", "Phone", "Enquiry", "Source", "Status", "Created at", "Updated at"];
  const rows = (leads ?? []).map((lead) => [
    lead.full_name, lead.email, lead.phone, lead.message, lead.source,
    lead.status, lead.created_at, lead.updated_at
  ]);
  const csv = [header, ...rows].map((row) => row.map(csvCell).join(",")).join("\r\n");
  const filename = `leadscope-leads-${new Date().toISOString().slice(0, 10)}.csv`;

  return new NextResponse("\uFEFF" + csv, {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff"
    }
  });
}
