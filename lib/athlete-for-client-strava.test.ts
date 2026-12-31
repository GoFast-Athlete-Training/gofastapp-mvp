import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { buildAthleteForClient } from './athlete-for-client';

describe('buildAthleteForClient Strava connection', () => {
  it('exposes strava_connected without leaking tokens', async () => {
    const payload = await buildAthleteForClient({
      id: 'a1',
      firstName: 'Test',
      strava_access_token: 'secret-access',
      strava_id: 4242,
      strava_connected_at: new Date('2025-01-01'),
    });

    assert.equal(payload.strava_connected, true);
    assert.equal(payload.strava_id, 4242);
    assert.equal('strava_access_token' in payload, false);
    assert.equal('garmin_access_token' in payload, false);
  });

  it('reports not connected when Strava token absent', async () => {
    const payload = await buildAthleteForClient({
      id: 'a1',
      strava_access_token: null,
    });
    assert.equal(payload.strava_connected, false);
  });
});