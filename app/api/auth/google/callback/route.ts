import { NextResponse } from "next/server";
import {
  peekGoogleOAuthCapability,
  resolveGoogleOAuthForwardTarget,
  sponsorManageSettingsErrorUrl,
} from "@/lib/google-oauth-callback-routing";

export const dynamic = "force-dynamic";

/**
 * Universal Google OAuth redirect URI (pr.gofastcrushgoals.com).
 * Forwards code + state to Admin (Calendar) or Sponsor Manage (Gmail) — tokens stay on those apps.
 */
export async function GET(request: Request) {
  const incoming = new URL(request.url);
  const error = incoming.searchParams.get("error");
  const code = incoming.searchParams.get("code");
  const state = incoming.searchParams.get("state");

  if (error) {
    return NextResponse.redirect(sponsorManageSettingsErrorUrl(error));
  }

  if (!code?.trim() || !state?.trim()) {
    return NextResponse.redirect(sponsorManageSettingsErrorUrl("missing"));
  }

  const capability = peekGoogleOAuthCapability(state);
  const targetBase = resolveGoogleOAuthForwardTarget(capability);
  if (targetBase.includes("/dashboard/settings")) {
    return NextResponse.redirect(targetBase);
  }

  return NextResponse.redirect(`${targetBase}${incoming.search}`);
}