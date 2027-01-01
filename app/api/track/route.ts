import { createHmac } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { getTrustedClientIp } from "@/lib/request-ip";
import { readLimitedBody } from "@/lib/read-limited-body";
import { getRuntimeSecret } from "@/lib/cloudflare-env";

export const runtime = "nodejs";

type TrackPayload = {
  siteKey?: string;
  anonymousId?: string;
  sessionId?: string;
  eventType?: "page_view" | "click" | "heartbeat";
  activeSeconds?: number;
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

function validOrigin(origin: string | null) {
  if (!origin) return false;
  try {
    const url = new URL(origin);
    return url.protocol === "https:" || url.hostname === "localhost" || url.hostname === "127.0.0.1";
  } catch {
    return false;
  }
}

function cleanTag(value: unknown, maxLength: number): string | null {
  if (typeof value !== "string") return null;
  const cleaned = value.trim().replace(/[\u0000-\u001f]/g, "").slice(0, maxLength);
  return cleaned || null;
}

export async function OPTIONS(request: NextRequest) {
  const origin = request.headers.get("origin");
  if (!validOrigin(origin)) return new NextResponse(null, { status: 403 });
  return new NextResponse(null, { status: 204, headers: corsHeaders(origin) });
}

export async function POST(request: NextRequest) {
  const origin = request.headers.get("origin");
  if (!validOrigin(origin)) {
    return NextResponse.json({ error: "A valid website origin is required" }, { status: 400 });
  }
  const headers = corsHeaders(origin);
  const bodyRead = await readLimitedBody(request, 5000);
  if (!bodyRead.ok) {
    return NextResponse.json(
      { error: bodyRead.reason === "too_large" ? "Request too large" : "Request body could not be read" },
      { status: bodyRead.reason === "too_large" ? 413 : 400, headers }
    );
  }
  const raw = bodyRead.body;

  let payload: TrackPayload;
  try {
    payload = JSON.parse(raw) as TrackPayload;
    if (!payload || Array.isArray(payload) || typeof payload !== "object") {
      return NextResponse.json({ error: "Invalid tracking payload" }, { status: 400, headers });
    }
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400, headers });
  }

  const siteKey = payload.siteKey ?? "";
  const anonymousId = payload.anonymousId ?? "";
  const sessionId = payload.sessionId ?? "";
  const eventType = payload.eventType;
  const activeSeconds = payload.activeSeconds ?? 0;
  if (
    !/^[0-9a-f-]{36}$/i.test(siteKey) ||
    !/^[a-zA-Z0-9-]{16,80}$/.test(anonymousId) ||
    !/^[0-9a-f-]{36}$/i.test(sessionId) ||
    (eventType !== "page_view" && eventType !== "click" && eventType !== "heartbeat") ||
    (eventType === "heartbeat"
      ? !Number.isInteger(activeSeconds) || activeSeconds < 1 || activeSeconds > 30
      : activeSeconds !== 0) ||
    payload.consentGranted !== true ||
    typeof payload.pagePath !== "string" ||
    !payload.pagePath.startsWith("/") ||
    payload.pagePath.length > 500
  ) {
    return NextResponse.json({ error: "Invalid tracking payload" }, { status: 400, headers });
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = getRuntimeSecret("SUPABASE_SERVICE_ROLE_KEY");
  const rateLimitSecret = getRuntimeSecret("LEADSCOPE_RATE_LIMIT_SECRET");
  const remoteIp = getTrustedClientIp(request);
  if (!supabaseUrl || !serviceRoleKey || !rateLimitSecret || rateLimitSecret.length < 32 || !remoteIp) {
    return NextResponse.json({ error: "Tracking security is not configured" }, { status: 503, headers });
  }

  const clientFingerprint = createHmac("sha256", rateLimitSecret).update(remoteIp).digest("hex");
  const supabase = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false }
  });
  const { data: store, error: storeError } = await supabase.from("stores").select("id")
    .eq("public_key", siteKey).eq("platform", "website").maybeSingle();
  if (storeError || !store) return NextResponse.json({ error: "Unknown tracking source." }, { status: 404, headers });
  const { data, error } = await supabase.rpc("ingest_website_event_with_quota", {
    p_public_key: siteKey,
    p_anonymous_id: anonymousId,
    p_session_id: sessionId,
    p_event_type: eventType,
    p_page_path: payload.pagePath,
    p_origin: origin,
    p_client_ip: clientFingerprint,
    p_source: cleanTag(payload.source, 120),
    p_medium: cleanTag(payload.medium, 120),
    p_campaign: cleanTag(payload.campaign, 160),
    p_consent_granted: true,
    p_active_seconds: activeSeconds
  });

  if (error) {
    const status = error.code === "42501" ? 403 : error.code === "54000" ? 429 : 400;
    return NextResponse.json({ error: status === 429 ? "Tracking rate limit exceeded" : "Tracking request was rejected" }, { status, headers });
  }

  return NextResponse.json(data ?? { accepted: true }, {
    headers: { "Cache-Control": "no-store", ...headers }
  });
}
