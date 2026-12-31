import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildStravaAuthUrl,
  getStravaRedirectUri,
  STRAVA_REQUESTED_SCOPES,
} from '../strava-oauth';

describe('Strava OAuth URL helpers', () => {
  const originalEnv = { ...process.env };

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  beforeEach(() => {
    process.env.STRAVA_CLIENT_ID = 'test-client-id';
    process.env.STRAVA_CLIENT_SECRET = 'test-secret';
  });

  it('pins production redirect URI to pr callback path', () => {
    process.env.NODE_ENV = 'production';
    const uri = getStravaRedirectUri();
    assert.equal(uri, 'https://pr.gofastcrushgoals.com/api/auth/strava/callback');
  });

  it('buildStravaAuthUrl includes client_id, redirect_uri, scopes and state', () => {
    process.env.NODE_ENV = 'production';
    const athleteId = 'athlete_cuid_123';
    const redirectUri = getStravaRedirectUri();
    const url = new URL(buildStravaAuthUrl(athleteId, redirectUri));

    assert.equal(url.searchParams.get('client_id'), 'test-client-id');
    assert.equal(url.searchParams.get('redirect_uri'), redirectUri);
    assert.equal(url.searchParams.get('response_type'), 'code');
    assert.equal(url.searchParams.get('scope'), STRAVA_REQUESTED_SCOPES);
    assert.equal(url.searchParams.get('state'), athleteId);
    assert.equal(url.hostname, 'www.strava.com');
    assert.equal(url.pathname, '/oauth/authorize');
  });
});