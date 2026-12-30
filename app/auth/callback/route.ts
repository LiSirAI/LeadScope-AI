import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

const safeNext = (value: string | null) =>
  value && value.startsWith("/") && !value.startsWith("//") && !value.includes("\\") ? value : "/";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const tokenHash = url.searchParams.get("token_hash");
  const otpType = url.searchParams.get("type");
  const isRecovery = otpType === "recovery";
  // Recovery links must always land on the password form, never the dashboard.
  const next = isRecovery ? "/update-password" : safeNext(url.searchParams.get("next"));
  const supabase = await createClient();

  if (code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) return NextResponse.redirect(new URL(next, url.origin));
  } else if (tokenHash && otpType && ["recovery", "email", "signup", "invite", "magiclink", "email_change"].includes(otpType)) {
    const { error } = await supabase.auth.verifyOtp({
      token_hash: tokenHash,
      type: otpType as "recovery" | "email" | "signup" | "invite" | "magiclink" | "email_change"
    });
    if (!error) return NextResponse.redirect(new URL(next, url.origin));
  }

  return NextResponse.redirect(new URL("/login?error=The%20link%20is%20invalid%20or%20has%20expired.%20Please%20request%20a%20new%20one.", url.origin));
}
