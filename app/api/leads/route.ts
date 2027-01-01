import { createHmac } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { getTrustedClientIp } from "@/lib/request-ip";
import { readLimitedBody } from "@/lib/read-limited-body";
import { getRuntimeSecret } from "@/lib/cloudflare-env";

export const runtime = "nodejs";

const corsHeaders = (origin: string) => ({
  "Access-Control-Allow-Origin": origin,
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
  "Vary": "Origin"
});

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
    return NextResponse.json({ error: "A valid HTTPS website origin is required" }, { status: 400 });
  }
  const headers = corsHeaders(origin);
  const bodyRead = await readLimitedBody(request, 6000);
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
    if (!body || Array.isArray(body) || typeof body !== "object") throw new Error("Invalid body");
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400, headers });
  }

  const publicKey = typeof body.publicKey === "string" ? body.publicKey : "";
  const name = typeof body.name === "string" ? body.name.trim() : "";
  const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  const phone = typeof body.phone === "string" ? body.phone.trim() : "";
  const message = typeof body.message === "string" ? body.message.trim() : "";
  const visitorId = typeof body.visitorId === "string" ? body.visitorId : null;
  const sessionId = typeof body.sessionId === "string" ? body.sessionId : null;
  const turnstileToken = typeof body.turnstileToken === "string" ? body.turnstileToken : "";
  if (
    !/^[0-9a-f-]{36}$/i.test(publicKey) ||
    !email ||
    email.length > 254 ||
    phone.length > 50 ||
    name.length > 160 ||
    message.length > 3000 ||
    (sessionId && !/^[0-9a-f-]{36}$/i.test(sessionId)) ||
    (visitorId && !/^[a-zA-Z0-9-]{16,80}$/.test(visitorId)) ||
    body.consent !== true ||
    !turnstileToken ||
    turnstileToken.length > 2048
  ) {
    return NextResponse.json({ error: "Please provide valid contact details, consent and bot verification" }, { status: 400, headers });
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = getRuntimeSecret("SUPABASE_SERVICE_ROLE_KEY");
  const turnstileSecret = getRuntimeSecret("TURNSTILE_SECRET_KEY");
  const rateLimitSecret = getRuntimeSecret("LEADSCOPE_RATE_LIMIT_SECRET");
  const remoteIp = getTrustedClientIp(request);

  if (!supabaseUrl || !serviceRoleKey || !turnstileSecret || !rateLimitSecret || rateLimitSecret.length < 32 || !remoteIp) {
    return NextResponse.json({ error: "Lead capture security is not configured" }, { status: 503, headers });
  }

  const originUrl = new URL(origin);
  let captchaVerified = false;
  try {
    const verifyResponse = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        secret: turnstileSecret,
        response: turnstileToken,
        remoteip: remoteIp
      }),
      cache: "no-store",
      signal: AbortSignal.timeout(8000)
    });
    if (verifyResponse.ok) {
      const result = await verifyResponse.json() as { success?: boolean; hostname?: string };
      captchaVerified = result.success === true && result.hostname?.toLowerCase() === originUrl.hostname.toLowerCase();
    }
  } catch {
    captchaVerified = false;
  }
  if (!captchaVerified) {
    return NextResponse.json({ error: "Bot verification failed. Please refresh and try again." }, { status: 403, headers });
  }

  const requestFingerprint = createHmac("sha256", rateLimitSecret).update(remoteIp).digest("hex");
  const supabase = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false }
  });
  const { data: source, error: sourceError } = await supabase.from("stores").select("id")
    .eq("public_key", publicKey).eq("platform", "website").maybeSingle();
  if (sourceError || !source) return NextResponse.json({ error: "Unknown lead capture source." }, { status: 404, headers });
  const { error } = await supabase.rpc("capture_public_lead_with_quota", {
    p_public_key: publicKey,
    p_name: name || null,
    p_email: email,
    p_phone: phone || null,
    p_message: message || null,
    p_visitor_id: visitorId,
    p_session_id: sessionId,
    p_origin: origin,
    p_consent: true,
    p_request_fingerprint: requestFingerprint
  });

  if (error) {
    const status = error.code === "54000" ? 429 : error.code === "42501" ? 403 : 400;
    return NextResponse.json({
      error: status === 429 ? "Too many enquiries. Please try again later." : "The enquiry could not be accepted."
    }, { status, headers });
  }

  return NextResponse.json({ success: true }, {
    status: 201,
    headers: { "Cache-Control": "no-store", ...headers }
  });
}
