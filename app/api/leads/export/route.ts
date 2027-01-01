import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

function csvCell(value: unknown): string {
  const text = value === null || value === undefined ? "" : String(value);
  // Prevent spreadsheet formula injection while preserving ordinary text.
  const safe = /^[\\s\\uFEFF]*[=+\\-@]/.test(text) ? "'" + text : text;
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

  const q = (request.nextUrl.searchParams.get("q") ?? "").replace(/[(),%]/g, " ").trim().slice(0, 100);
  const status = request.nextUrl.searchParams.get("status") ?? "";
  const priority = request.nextUrl.searchParams.get("priority") ?? "";
  const allowedStatuses = ["new", "contacted", "qualified", "won", "lost"];
  if (status && !allowedStatuses.includes(status)) {
    return NextResponse.json({ error: "Invalid lead status filter" }, { status: 400 });
  }
  if (priority && !["high", "medium", "low"].includes(priority)) {
    return NextResponse.json({ error: "Invalid lead priority filter" }, { status: 400 });
  }

  let leadQuery = supabase.from("leads")
    .select("full_name,email,phone,message,source,status,created_at,updated_at")
    .eq("tenant_id", tenantId)
    .neq("status", "deleted")
    .order("created_at", { ascending: false })
    .limit(10000);
  if (q) leadQuery = leadQuery.or(`full_name.ilike.%${q}%,email.ilike.%${q}%,phone.ilike.%${q}%`);
  if (status) leadQuery = leadQuery.eq("status", status);
  const { data: leads, error } = await leadQuery;
  if (error) return NextResponse.json({ error: "Could not export CRM records" }, { status: 500 });

  const priorityOf = (lead: { status: string; created_at: string; email: string | null; phone: string | null; message: string | null; full_name: string | null; source: string | null }) => {
    const ageDays = Math.max(0, (Date.now() - new Date(lead.created_at).getTime()) / 86400000);
    let score = 0;
    if (lead.status === "new" || lead.status === "qualified") score += 25;
    else if (lead.status === "contacted") score += 12;
    else if (lead.status === "won") score += 5;
    if (lead.email || lead.phone) score += 15;
    if (lead.message?.trim()) score += 15;
    if (lead.full_name?.trim()) score += 5;
    if (lead.source?.trim()) score += 5;
    if (ageDays <= 1) score += 20;
    else if (ageDays <= 3) score += 12;
    else if (ageDays <= 7) score += 5;
    else if (lead.status === "new" && ageDays > 14) score -= 10;
    if (lead.status === "lost") score = 0;
    score = Math.max(0, Math.min(100, score));
    return score >= 65 ? "high" : score >= 40 ? "medium" : "low";
  };
  const filteredLeads = priority ? (leads ?? []).filter((lead) => priorityOf(lead) === priority) : (leads ?? []);
  const header = ["Name", "Email", "Phone", "Enquiry", "Source", "Status", "Created at", "Updated at"];
  const rows = filteredLeads.map((lead) => [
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
