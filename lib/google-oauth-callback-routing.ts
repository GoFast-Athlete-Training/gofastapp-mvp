import { getGoFastAppPublicUrl } from "@/lib/gofast-app-public-url";

export type GoogleOAuthForwardCapability = "calendar" | "gmail_read" | "gmail_send";

function parseCapability(raw: unknown): GoogleOAuthForwardCapability | null {
  if (raw === "calendar" || raw === "gmail_read" || raw === "gmail_send") return raw;
  if (raw === "google") return "calendar";
  if (raw === "gmail") return "gmail_read";
  return null;
}

/** Routing-only peek at signed OAuth state (MAC not verified here). */
export function peekGoogleOAuthCapability(state: string): GoogleOAuthForwardCapability | null {
  const token = state.trim();
  const dot = token.indexOf(".");
  if (dot <= 0) return null;
  const body = token.slice(0, dot);
  try {
    const parsed = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as Record<string, unknown>;
    if (parsed.purpose === "google_oauth" || parsed.capability || parsed.purpose === "google" || parsed.purpose === "gmail") {
      return parseCapability(parsed.capability ?? parsed.purpose);
    }
    return parseCapability(parsed.capability ?? parsed.purpose);
  } catch {
    return null;
  }
}

export function googleOAuthProdCallbackUrl(): string {
  return `${getGoFastAppPublicUrl()}/api/auth/google/callback`;
}

export function gfcompanyAdminOrigin(): string {
  return (
    process.env.GOFAST_COMPANY_ADMIN_URL?.trim() ||
    process.env.NEXT_PUBLIC_GOFAST_COMPANY_ADMIN_URL?.trim() ||
    "https://admin.gofastcrushgoals.com"
  ).replace(/\/$/, "");
}

export function sponsorManageOrigin(): string {
  return (
    process.env.GOFAST_SPONSOR_MANAGE_URL?.trim() ||
    process.env.NEXT_PUBLIC_GOFAST_SPONSOR_MANAGE_URL?.trim() ||
    "https://sponsormanage.gofastcrushgoals.com"
  ).replace(/\/$/, "");
}

export function sponsorManageSettingsErrorUrl(reason: string): string {
  const base = `${sponsorManageOrigin()}/dashboard/settings`;
  return `${base}?google=error&reason=${encodeURIComponent(reason)}`;
}

export function resolveGoogleOAuthForwardTarget(capability: GoogleOAuthForwardCapability | null): string {
  if (capability === "calendar") {
    return `${gfcompanyAdminOrigin()}/api/scheduler/google/callback`;
  }
  if (capability === "gmail_read" || capability === "gmail_send") {
    return `${sponsorManageOrigin()}/api/integrations/google/callback`;
  }
  return sponsorManageSettingsErrorUrl("state");
}