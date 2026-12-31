import { Prisma } from '@prisma/client';
import { prisma } from './prisma';
import { refreshStravaToken } from './strava/strava-token-manager';

const TOKEN_FRESH_SKEW_SEC = 60;

/** Thrown when no Strava access token on the athlete row. */
export class StravaNotConnectedError extends Error {
  constructor(message = 'Strava not connected') {
    super(message);
    this.name = 'StravaNotConnectedError';
  }
}

export async function updateStravaConnection(
  athleteId: string,
  data: {
    strava_id?: number | null;
    strava_access_token: string;
    strava_refresh_token: string;
    strava_expires_at: number;
    strava_scope?: string | null;
  }
) {
  const payload: Prisma.AthleteUpdateInput = {
    strava_access_token: data.strava_access_token,
    strava_refresh_token: data.strava_refresh_token,
    strava_expires_at: data.strava_expires_at,
    strava_connected_at: new Date(),
  };

  if (data.strava_scope !== undefined) {
    payload.strava_scope = data.strava_scope;
  }
  if (data.strava_id !== undefined) {
    payload.strava_id = data.strava_id;
  }

  return prisma.athlete.update({
    where: { id: athleteId },
    data: payload,
  });
}

async function wipeStravaConnectionFields(athleteId: string) {
  return prisma.athlete.update({
    where: { id: athleteId },
    data: {
      strava_id: null,
      strava_access_token: null,
      strava_refresh_token: null,
      strava_expires_at: null,
      strava_scope: null,
      strava_connected_at: null,
    },
  });
}

async function revokeStravaTokenOnProvider(token: string): Promise<void> {
  const clientId = process.env.STRAVA_CLIENT_ID?.trim();
  const clientSecret = process.env.STRAVA_CLIENT_SECRET?.trim();
  if (!clientId || !clientSecret) return;

  const basic = Buffer.from(`${clientId}:${clientSecret}`).toString('base64');
  try {
    await fetch('https://www.strava.com/oauth/revoke', {
      method: 'POST',
      headers: {
        Authorization: `Basic ${basic}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({ token }),
    });
  } catch {
    // local wipe still proceeds
  }
}

export async function disconnectStrava(athleteId: string) {
  const athlete = await prisma.athlete.findUnique({
    where: { id: athleteId },
    select: {
      strava_access_token: true,
      strava_refresh_token: true,
    },
  });

  const revokeTarget =
    athlete?.strava_refresh_token?.trim() || athlete?.strava_access_token?.trim();
  if (revokeTarget) {
    await revokeStravaTokenOnProvider(revokeTarget);
  }

  return wipeStravaConnectionFields(athleteId);
}

export async function requireStravaToken(athleteId: string): Promise<string> {
  const athlete = await prisma.athlete.findUnique({
    where: { id: athleteId },
    select: { strava_access_token: true },
  });
  const t = athlete?.strava_access_token?.trim();
  if (!t) {
    throw new StravaNotConnectedError();
  }
  return t;
}

/** Refresh when within skew of expiry, then return a usable access token. */
export async function requireStravaTokenFresh(athleteId: string): Promise<string> {
  const athlete = await prisma.athlete.findUnique({
    where: { id: athleteId },
    select: {
      strava_access_token: true,
      strava_refresh_token: true,
      strava_expires_at: true,
    },
  });

  const t = athlete?.strava_access_token?.trim();
  if (!t) {
    throw new StravaNotConnectedError();
  }

  if (!athlete?.strava_refresh_token?.trim()) {
    return t;
  }

  const nowSec = Math.floor(Date.now() / 1000);
  const expiresAt = athlete.strava_expires_at ?? 0;
  const needsRefresh = expiresAt > 0 && expiresAt <= nowSec + TOKEN_FRESH_SKEW_SEC;

  if (!needsRefresh) {
    return t;
  }

  const refreshed = await refreshStravaToken(athleteId);
  if (refreshed.success && refreshed.accessToken?.trim()) {
    return refreshed.accessToken.trim();
  }

  return t;
}