import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

const corsHeaders = (origin: string) => ({
  "Access-Control-Allow-Origin": origin,
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
  "Vary": "Origin"
});

export async function OPTIONS(request: NextRequest) {
  const origin = request.headers.get("origin") ?? "";
  return new NextResponse(null, { status: 204, headers: corsHeaders(origin) });
}

export async function POST(request: NextRequest) {
  const origin = request.headers.get("origin") ?? "";
  if (!origin || origin.length > 500) return NextResponse.json({ error: "Origin is required" }, { status: 400 });
  const headers = corsHeaders(origin);
  const length = Number(request.headers.get("content-length") ?? "0");
  if (length > 6000) return NextResponse.json({ error: "Request too large" }, { status: 413, headers });
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "Invalid JSON" }, { status: 400, headers }); }
  const publicKey = typeof body.publicKey === "string" ? body.publicKey : "";
  const name = typeof body.name === "string" ? body.name.trim() : "";
  const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  const phone = typeof body.phone === "string" ? body.phone.trim() : "";
  const message = typeof body.message === "string" ? body.message.trim() : "";
  const visitorId = typeof body.visitorId === "string" ? body.visitorId : null;
  const sessionId = typeof body.sessionId === "string" ? body.sessionId : null;
  if (!/^[0-9a-f-]{36}$/i.test(publicKey) || (!email && !phone) || email.length > 254 || phone.length > 50 || name.length > 160 || message.length > 3000 || (sessionId && !/^[0-9a-f-]{36}$/i.test(sessionId)) || (visitorId && visitorId.length > 80) || body.consent !== true) {
    return NextResponse.json({ error: "Please provide valid contact details and explicit consent" }, { status: 400, headers });
  }
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return NextResponse.json({ error: "Lead capture is not configured" }, { status: 503, headers });
  const supabase = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data, error } = await supabase.rpc("capture_public_lead", {
    p_public_key: publicKey, p_name: name, p_email: email || null, p_phone: phone || null,
    p_message: message || null, p_visitor_id: visitorId, p_session_id: sessionId,
    p_origin: origin, p_consent: true
  });
  if (error) return NextResponse.json({ error: error.message }, { status: 400, headers });
  return NextResponse.json({ success: true, leadId: data }, { status: 201, headers });
}
