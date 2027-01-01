import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { readLimitedBody } from "@/lib/read-limited-body";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const TYPES = ["product", "landing", "seo", "traffic", "social", "email", "ads"] as const;
const BRIEF_FIELDS = ["audience", "features", "offer", "tone", "platforms"] as const;

async function getWorkspaceAccess(request: NextRequest) {
  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) return { response: NextResponse.json({ error: "Authentication required." }, { status: 401 }) };
  const workspaceId = request.nextUrl.searchParams.get("workspaceId") || "";
  if (!UUID.test(workspaceId)) return { response: NextResponse.json({ error: "A valid workspace ID is required." }, { status: 400 }) };
  const { data: member, error } = await supabase.from("tenant_members").select("tenant_id")
    .eq("tenant_id", workspaceId).eq("user_id", user.id).maybeSingle();
  if (error || !member) return { response: NextResponse.json({ error: "Workspace access denied." }, { status: 403 }) };
  return { supabase, user, workspaceId };
}

export async function GET(request: NextRequest) {
  const access = await getWorkspaceAccess(request);
  if ("response" in access) return access.response;
  const { data, error } = await access.supabase.from("marketing_content_drafts")
    .select("id,draft_type,product_name,content,brief,created_at,updated_at")
    .eq("tenant_id", access.workspaceId).order("updated_at", { ascending: false }).limit(10);
  if (error) return NextResponse.json({ error: "Saved marketing drafts could not be loaded." }, { status: 500 });
  return NextResponse.json({ drafts: data ?? [] }, { headers: { "Cache-Control": "private, no-store" } });
}

export async function POST(request: NextRequest) {
  const access = await getWorkspaceAccess(request);
  if ("response" in access) return access.response;
  const bodyRead = await readLimitedBody(request, 32_000);
  if (!bodyRead.ok) return NextResponse.json({ error: "Draft request is too large or could not be read." }, { status: bodyRead.reason === "too_large" ? 413 : 400 });
  let body: Record<string, unknown>;
  try {
    body = JSON.parse(bodyRead.body) as Record<string, unknown>;
    if (!body || Array.isArray(body) || typeof body !== "object") throw new Error("Invalid body");
  } catch {
    return NextResponse.json({ error: "A valid JSON request is required." }, { status: 400 });
  }
  const id = typeof body.id === "string" ? body.id : "";
  const type = typeof body.type === "string" && TYPES.includes(body.type as typeof TYPES[number]) ? body.type : "";
  const productName = typeof body.productName === "string" ? body.productName.trim() : "";
  const content = typeof body.content === "string" ? body.content.trim() : "";
  if ((id && !UUID.test(id)) || !type || productName.length < 1 || productName.length > 120 || !content || content.length > 20_000) {
    return NextResponse.json({ error: "Draft fields are invalid or exceed the allowed length." }, { status: 400 });
  }
  const rawBrief = body.brief && typeof body.brief === "object" && !Array.isArray(body.brief) ? body.brief as Record<string, unknown> : {};
  const brief: Record<string, string | string[]> = {};
  for (const field of BRIEF_FIELDS) {
    const value = rawBrief[field];
    if (field === "platforms") {
      if (Array.isArray(value)) brief[field] = [...new Set(value.filter((item): item is string => typeof item === "string" && item.trim().length > 0 && item.length <= 40))].slice(0, 5);
    } else if (typeof value === "string") {
      brief[field] = value.slice(0, field === "features" ? 1200 : 300);
    }
  }
  const values = {
    tenant_id: access.workspaceId,
    draft_type: type,
    product_name: productName,
    content,
    brief,
    updated_at: new Date().toISOString()
  };
  if (id) {
    const { data, error } = await access.supabase.from("marketing_content_drafts").update(values)
      .eq("id", id).eq("tenant_id", access.workspaceId)
      .select("id,draft_type,product_name,content,brief,created_at,updated_at").maybeSingle();
    if (error || !data) return NextResponse.json({ error: "Draft could not be updated." }, { status: error ? 500 : 404 });
    return NextResponse.json({ draft: data }, { headers: { "Cache-Control": "no-store" } });
  }
  const { data, error } = await access.supabase.from("marketing_content_drafts")
    .insert({ ...values, created_by: access.user.id }).select("id,draft_type,product_name,content,brief,created_at,updated_at").single();
  if (error || !data) return NextResponse.json({ error: "Draft could not be saved." }, { status: 500 });
  return NextResponse.json({ draft: data }, { status: 201, headers: { "Cache-Control": "no-store" } });
}

export async function DELETE(request: NextRequest) {
  const access = await getWorkspaceAccess(request);
  if ("response" in access) return access.response;
  const bodyRead = await readLimitedBody(request, 2_000);
  if (!bodyRead.ok) return NextResponse.json({ error: "Delete request could not be read." }, { status: 400 });
  let body: { id?: unknown };
  try {
    body = JSON.parse(bodyRead.body) as { id?: unknown };
    if (!body || Array.isArray(body) || typeof body !== "object") throw new Error("Invalid body");
  } catch {
    return NextResponse.json({ error: "A valid JSON request is required." }, { status: 400 });
  }
  const id = typeof body.id === "string" ? body.id : "";
  if (!UUID.test(id)) return NextResponse.json({ error: "A valid draft ID is required." }, { status: 400 });
  const { error } = await access.supabase.from("marketing_content_drafts").delete()
    .eq("id", id).eq("tenant_id", access.workspaceId);
  if (error) return NextResponse.json({ error: "Draft could not be deleted." }, { status: 500 });
  return NextResponse.json({ deleted: true }, { headers: { "Cache-Control": "no-store" } });
}
