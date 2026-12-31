/**
 * Per-athlete Strava token refresh with in-flight mutex.
 * Uses Athlete.strava_* columns only — never STRAVA_ACCESS_TOKEN env.
 */

import { prisma } from '../prisma';

export interface RefreshStravaTokenResult {
  success: boolean;
  accessToken?: string;
  refreshToken?: string;
  expiresAt?: number;
  error?: string;
}

const refreshInFlight = new Map<string, Promise<RefreshStravaTokenResult>>();

export async function refreshStravaToken(athleteId: string): Promise<RefreshStravaTokenResult> {
  const existing = refreshInFlight.get(athleteId);
  if (existing) {
    return existing;
  }

  const work = refreshStravaTokenOnce(athleteId).finally(() => {
    refreshInFlight.delete(athleteId);
  });
  refreshInFlight.set(athleteId, work);
  return work;
}

async function refreshStravaTokenOnce(athleteId: string): Promise<RefreshStravaTokenResult> {
  try {
    const athlete = await prisma.athlete.findUnique({
      where: { id: athleteId },
      select: {
        strava_refresh_token: true,
        strava_access_token: true,
        strava_expires_at: true,
      },
    });

    if (!athlete?.strava_refresh_token?.trim()) {
      return { success: false, error: 'No Strava refresh token' };
    }

    const clientId = process.env.STRAVA_CLIENT_ID?.trim();
    const clientSecret = process.env.STRAVA_CLIENT_SECRET?.trim();
    if (!clientId || !clientSecret) {
      return { success: false, error: 'Strava OAuth credentials not configured' };
    }

    const response = await fetch('https://www.strava.com/oauth/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: clientId,
        client_secret: clientSecret,
        grant_type: 'refresh_token',
        refresh_token: athlete.strava_refresh_token.trim(),
      }),
    });

    if (!response.ok) {
      const text = await response.text();
      console.error('❌ Strava token refresh failed:', response.status, text);
      return {
        success: false,
        error: `Token refresh failed: ${response.status}`,
      };
    }

    const tokenData = (await response.json()) as {
      access_token?: string;
      refresh_token?: string;
      expires_at?: number;
    };

    if (!tokenData.access_token) {
      return { success: false, error: 'Incomplete refresh response' };
    }

    const newRefresh = tokenData.refresh_token?.trim() || athlete.strava_refresh_token.trim();
    const expiresAt =
      typeof tokenData.expires_at === 'number' && Number.isFinite(tokenData.expires_at)
        ? Math.trunc(tokenData.expires_at)
        : athlete.strava_expires_at;

    await prisma.athlete.update({
      where: { id: athleteId },
      data: {
        strava_access_token: tokenData.access_token,
        strava_refresh_token: newRefresh,
        ...(expiresAt != null ? { strava_expires_at: expiresAt } : {}),
      },
    });

    return {
      success: true,
      accessToken: tokenData.access_token,
      refreshToken: newRefresh,
      expiresAt: expiresAt ?? undefined,
    };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Token refresh failed';
    console.error('❌ Strava token refresh error:', err);
    return { success: false, error: msg };
  }
}