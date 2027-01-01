import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { readLimitedBody } from "@/lib/read-limited-body";
import { getRuntimeSecret } from "@/lib/cloudflare-env";

export const runtime = "nodejs";

function corsHeaders(origin: string) {
  return {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Cache-Control": "no-store",
    Vary: "Origin"
  };
}

function validOrigin(value: string) {
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.hostname === "localhost" || url.hostname === "127.0.0.1";
  } catch {
    return false;
  }
}

export async function OPTIONS(request: NextRequest) {
  const origin = request.headers.get("origin") ?? "";
  if (!origin || !validOrigin(origin)) return new NextResponse(null, { status: 403 });
  return new NextResponse(null, { status: 204, headers: corsHeaders(origin) });
}

export async function POST(request: NextRequest) {
  const origin = request.headers.get("origin") ?? "";
  if (!origin || origin.length > 500 || !validOrigin(origin)) {
    return NextResponse.json({ error: "A valid website origin is required" }, { status: 400 });
  }

  const headers = corsHeaders(origin);
  const bodyRead = await readLimitedBody(request, 2000);
  if (!bodyRead.ok) {
    return NextResponse.json(
      { error: bodyRead.reason === "too_large" ? "Request too large" : "Request body could not be read" },
      { status: bodyRead.reason === "too_large" ? 413 : 400, headers }
    );
  }
  const rawBody = bodyRead.body;

  let body: Record<string, unknown>;
  try {
    body = JSON.parse(rawBody) as Record<string, unknown>;
    if (!body || Array.isArray(body) || typeof body !== "object") {
      return NextResponse.json({ error: "Invalid consent withdrawal request" }, { status: 400, headers });
    }
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400, headers });
  }

  const publicKey = typeof body.siteKey === "string" ? body.siteKey : "";
  const anonymousId = typeof body.anonymousId === "string" ? body.anonymousId : "";
  const sessionId = typeof body.sessionId === "string" ? body.sessionId : "";

  if (
    !/^[0-9a-f-]{36}$/i.test(publicKey) ||
    !/^[a-zA-Z0-9-]{16,80}$/.test(anonymousId) ||
    !/^[0-9a-f-]{36}$/i.test(sessionId)
  ) {
    return NextResponse.json({ error: "Invalid consent withdrawal request" }, { status: 400, headers });
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = getRuntimeSecret("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !serviceRoleKey) {
    return NextResponse.json({ error: "Privacy endpoint is not configured" }, { status: 503, headers });
  }

  const supabase = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false }
  });
  const { error } = await supabase.rpc("withdraw_website_visitor_consent", {
    p_public_key: publicKey,
    p_anonymous_id: anonymousId,
    p_session_id: sessionId,
    p_origin: origin
  });

  if (error) {
    const status = error.code === "42501" ? 403 : 400;
    return NextResponse.json({ error: "Consent withdrawal could not be processed" }, { status, headers });
  }

  // Idempotent response: no remaining visitor record is also a successful withdrawal.
  return NextResponse.json({ success: true }, { status: 200, headers });
}
