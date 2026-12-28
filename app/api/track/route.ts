import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

export const runtime = "nodejs";

type TrackPayload = {
  siteKey?: string;
  anonymousId?: string;
  sessionId?: string;
  eventType?: "page_view" | "click";
  pagePath?: string;
  source?: string | null;
  medium?: string | null;
  campaign?: string | null;
  consentGranted?: boolean;
};

function corsHeaders(origin: string | null) {
  return {
    ...(origin ? { "Access-Control-Allow-Origin": origin } : {}),
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Vary": "Origin"
  };
}

function cleanTag(value: unknown, maxLength: number): string | null {
  if (typeof value !== "string") return null;
  const cleaned = value.trim().replace(/[\u0000-\u001f]/g, "").slice(0, maxLength);
  return cleaned || null;
}

export async function OPTIONS(request: NextRequest) {
  return new NextResponse(null, { status: 204, headers: corsHeaders(request.headers.get("origin")) });
}

export async function POST(request: NextRequest) {
  const origin = request.headers.get("origin");
  if (!origin) {
    return NextResponse.json({ error: "Missing website origin" }, { status: 400, headers: corsHeaders(origin) });
  }

  let payload: TrackPayload;
  try {
    const raw = await request.text();
    if (raw.length > 5000) {
      return NextResponse.json({ error: "Request too large" }, { status: 413, headers: corsHeaders(origin) });
    }
    payload = JSON.parse(raw) as TrackPayload;
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400, headers: corsHeaders(origin) });
  }

  const siteKey = payload.siteKey ?? "";
  const anonymousId = payload.anonymousId ?? "";
  const sessionId = payload.sessionId ?? "";
  const eventType = payload.eventType;

  if (
    !/^[0-9a-f-]{36}$/i.test(siteKey) ||
    !/^[a-zA-Z0-9-]{16,80}$/.test(anonymousId) ||
    !/^[0-9a-f-]{36}$/i.test(sessionId) ||
    (eventType !== "page_view" && eventType !== "click") ||
    payload.consentGranted !== true ||
    typeof payload.pagePath !== "string" ||
    !payload.pagePath.startsWith("/") ||
    payload.pagePath.length > 500
  ) {
    return NextResponse.json({ error: "Invalid tracking payload" }, { status: 400, headers: corsHeaders(origin) });
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const publishableKey =
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ??
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!supabaseUrl || !publishableKey) {
    return NextResponse.json({ error: "Tracking service is not configured" }, { status: 503, headers: corsHeaders(origin) });
  }

  const forwardedIp = request.headers.get("x-nf-client-connection-ip") ??
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ??
    "unknown";

  const supabase = createClient(supabaseUrl, publishableKey, {
    auth: { persistSession: false, autoRefreshToken: false }
  });

  const { data, error } = await supabase.rpc("ingest_website_event", {
    p_public_key: siteKey,
    p_anonymous_id: anonymousId,
    p_session_id: sessionId,
    p_event_type: eventType,
    p_page_path: payload.pagePath,
    p_origin: origin,
    p_client_ip: forwardedIp,
    p_source: cleanTag(payload.source, 120),
    p_medium: cleanTag(payload.medium, 120),
    p_campaign: cleanTag(payload.campaign, 160),
    p_consent_granted: payload.consentGranted === true
  });

  if (error) {
    const status = error.code === "42501" ? 403 :
      error.code === "54000" ? 429 : 400;
    return NextResponse.json({ error: error.message }, { status, headers: corsHeaders(origin) });
  }

  return NextResponse.json(data ?? { accepted: true }, {
    headers: { "Cache-Control": "no-store", ...corsHeaders(origin) }
  });
}
