/**
 * Strava OAuth helpers — authorization URL, token exchange, connect completion.
 */

import { updateStravaConnection } from './domain-strava';

const PROD_STRAVA_OAUTH_ORIGIN = 'https://pr.gofastcrushgoals.com';

export const STRAVA_OAUTH_AUTHORIZE_URL = 'https://www.strava.com/oauth/authorize';
export const STRAVA_OAUTH_TOKEN_URL = 'https://www.strava.com/oauth/token';
export const STRAVA_OAUTH_REVOKE_URL = 'https://www.strava.com/oauth/revoke';

/** Scopes requested at connect. Athlete may grant a subset. */
export const STRAVA_REQUESTED_SCOPES = 'read,activity:read';

export interface StravaOAuthResult {
  success: boolean;
  athleteId?: string;
  stravaAthleteId?: number;
  error?: string;
  conflict?: boolean;
}

export interface StravaTokenResponse {
  access_token: string;
  refresh_token: string;
  expires_at: number;
  expires_in?: number;
  token_type?: string;
  scope?: string;
  athlete?: { id?: number };
}

export function getStravaOAuthServerUrl(): string {
  let serverUrl =
    process.env.SERVER_URL ||
    process.env.NEXT_PUBLIC_APP_URL ||
    (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : '');

  if (process.env.NODE_ENV === 'production') {
    serverUrl = PROD_STRAVA_OAUTH_ORIGIN;
  }

  if (!serverUrl) {
    throw new Error('SERVER_URL or NEXT_PUBLIC_APP_URL must be set');
  }

  return serverUrl.replace(/\/$/, '');
}

export function getStravaRedirectUri(): string {
  return `${getStravaOAuthServerUrl()}/api/auth/strava/callback`;
}

function getStravaClientCredentials(): { clientId: string; clientSecret: string } | null {
  const clientId = process.env.STRAVA_CLIENT_ID?.trim();
  const clientSecret = process.env.STRAVA_CLIENT_SECRET?.trim();
  if (!clientId || !clientSecret) return null;
  return { clientId, clientSecret };
}

export function buildStravaAuthUrl(athleteId: string, redirectUri: string): string {
  const creds = getStravaClientCredentials();
  if (!creds) {
    throw new Error('STRAVA_CLIENT_ID and STRAVA_CLIENT_SECRET must be configured');
  }

  const params = new URLSearchParams({
    client_id: creds.clientId,
    redirect_uri: redirectUri,
    response_type: 'code',
    approval_prompt: 'auto',
    scope: STRAVA_REQUESTED_SCOPES,
    state: athleteId,
  });

  return `${STRAVA_OAUTH_AUTHORIZE_URL}?${params.toString()}`;
}

export async function exchangeStravaAuthorizationCode(
  code: string,
  redirectUri: string
): Promise<{ success: boolean; tokens?: StravaTokenResponse; error?: string }> {
  const creds = getStravaClientCredentials();
  if (!creds) {
    return { success: false, error: 'Strava OAuth credentials not configured' };
  }

  try {
    const response = await fetch(STRAVA_OAUTH_TOKEN_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: creds.clientId,
        client_secret: creds.clientSecret,
        code,
        grant_type: 'authorization_code',
        redirect_uri: redirectUri,
      }),
    });

    if (!response.ok) {
      const text = await response.text();
      console.error('❌ Strava token exchange failed:', response.status, text);
      return { success: false, error: `Token exchange failed: ${response.status}` };
    }

    const tokens = (await response.json()) as StravaTokenResponse;
    if (!tokens.access_token || !tokens.refresh_token || !tokens.expires_at) {
      return { success: false, error: 'Incomplete token response from Strava' };
    }

    return { success: true, tokens };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Token exchange failed';
    console.error('❌ Strava token exchange error:', err);
    return { success: false, error: msg };
  }
}

export async function completeStravaOAuth(
  athleteId: string,
  code: string,
  grantedScopeFromQuery: string | null
): Promise<StravaOAuthResult> {
  const redirectUri = getStravaRedirectUri();
  const exchange = await exchangeStravaAuthorizationCode(code, redirectUri);

  if (!exchange.success || !exchange.tokens) {
    return { success: false, error: exchange.error || 'Token exchange failed' };
  }

  const { tokens } = exchange;
  const scope =
    (tokens.scope?.trim() || grantedScopeFromQuery?.trim() || STRAVA_REQUESTED_SCOPES) ?? null;
  const stravaAthleteId =
    typeof tokens.athlete?.id === 'number' && Number.isFinite(tokens.athlete.id)
      ? Math.trunc(tokens.athlete.id)
      : undefined;

  try {
    await updateStravaConnection(athleteId, {
      strava_id: stravaAthleteId ?? null,
      strava_access_token: tokens.access_token,
      strava_refresh_token: tokens.refresh_token,
      strava_expires_at: Math.trunc(tokens.expires_at),
      strava_scope: scope,
    });
  } catch (err: unknown) {
    const code = (err as { code?: string })?.code;
    if (code === 'P2002') {
      return {
        success: false,
        conflict: true,
        error:
          'This Strava account is already linked to another GoFast athlete. Disconnect it there first.',
      };
    }
    throw err;
  }

  return {
    success: true,
    athleteId,
    stravaAthleteId,
  };
}