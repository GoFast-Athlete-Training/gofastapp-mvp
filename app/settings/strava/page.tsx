'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import api from '@/lib/api';
import { LocalStorageAPI } from '@/lib/localstorage';

export default function StravaSettingsPage() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [athlete, setAthlete] = useState<Record<string, unknown> | null>(null);
  const [athleteReady, setAthleteReady] = useState(false);

  const refreshAthlete = () => {
    const id = LocalStorageAPI.getAthleteId();
    if (!id) return;
    api.get(`/athlete/${id}`).then((res) => {
      if (res.data?.athlete) setAthlete(res.data.athlete);
    });
  };

  useEffect(() => {
    const id = LocalStorageAPI.getAthleteId();
    if (!id) {
      router.replace('/welcome');
      return;
    }
    api
      .get(`/athlete/${id}`)
      .then((res) => {
        if (res.data?.athlete) {
          setAthlete(res.data.athlete);
          setAthleteReady(true);
        } else {
          router.replace('/welcome');
        }
      })
      .catch(() => router.replace('/welcome'));
  }, [router]);

  const handleConnect = async () => {
    if (!athlete?.id) {
      alert('Please sign in to connect Strava');
      return;
    }

    setBusy(true);
    try {
      const { data } = await api.get<{
        success?: boolean;
        authUrl?: string;
        error?: string;
      }>('/auth/strava/authorize', {
        params: { athleteId: String(athlete.id) },
      });
      if (!data.success || !data.authUrl) {
        throw new Error(data.error || 'Invalid response from server');
      }

      const popup = window.open(
        data.authUrl,
        'strava-oauth',
        'width=600,height=700,scrollbars=yes,resizable=yes'
      );

      if (!popup) {
        alert('Popup blocked. Please allow popups for this site.');
        return;
      }

      const checkPopup = setInterval(() => {
        if (popup.closed) {
          clearInterval(checkPopup);
          setBusy(false);
          refreshAthlete();
        }
      }, 500);

      const messageHandler = (event: MessageEvent) => {
        if (event.origin !== window.location.origin) return;
        if (event.data.type === 'STRAVA_OAUTH_SUCCESS') {
          clearInterval(checkPopup);
          if (!popup.closed) popup.close();
          setBusy(false);
          refreshAthlete();
          window.removeEventListener('message', messageHandler);
        } else if (event.data.type === 'STRAVA_OAUTH_ERROR') {
          clearInterval(checkPopup);
          if (!popup.closed) popup.close();
          setBusy(false);
          alert('Failed to connect Strava: ' + (event.data.error || 'Unknown error'));
          window.removeEventListener('message', messageHandler);
        }
      };
      window.addEventListener('message', messageHandler);
    } catch (error: unknown) {
      console.error('Error connecting Strava:', error);
      alert(
        'Failed to connect Strava: ' +
          (error instanceof Error ? error.message : 'Unknown error')
      );
      setBusy(false);
    }
  };

  const handleDisconnect = async () => {
    if (
      !confirm(
        'Disconnect your Strava account from GoFast? Activity sync through Garmin is unchanged.'
      )
    ) {
      return;
    }

    setBusy(true);
    try {
      await api.post('/auth/strava/disconnect');
      refreshAthlete();
    } catch (error: unknown) {
      console.error('Error disconnecting:', error);
      const msg =
        error && typeof error === 'object' && 'response' in error
          ? (error as { response?: { data?: { error?: string } } }).response?.data?.error
          : undefined;
      alert(msg || (error instanceof Error ? error.message : 'Disconnect failed'));
    } finally {
      setBusy(false);
    }
  };

  const connected = !!athlete?.strava_connected;

  if (!athleteReady) {
    return (
      <div className="min-h-screen bg-gray-50 p-8">
        <div className="max-w-2xl mx-auto space-y-8">
          <button
            type="button"
            onClick={() => router.push('/settings')}
            className="mb-2 text-blue-600 hover:text-blue-700"
          >
            ← Back to Settings
          </button>
          <div className="flex flex-col items-center justify-center py-20 text-gray-500">
            <div
              className="h-10 w-10 animate-spin rounded-full border-2 border-gray-200 border-t-orange-600 mb-4"
              aria-hidden
            />
            <p className="text-sm">Loading connection…</p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50 p-8">
      <div className="max-w-2xl mx-auto space-y-8">
        <button
          type="button"
          onClick={() => router.push('/settings')}
          className="mb-2 text-blue-600 hover:text-blue-700"
        >
          ← Back to Settings
        </button>

        <div className="flex items-center gap-4">
          <MotionStravaLogo />
          <h1 className="text-3xl font-bold text-gray-900">Strava</h1>
        </div>

        <section className="bg-white rounded-lg shadow border border-gray-200 p-6 space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-lg font-semibold text-gray-900">Connection</h2>
            <span
              className={
                connected
                  ? 'text-xs font-medium rounded-full px-2 py-0.5 bg-orange-100 text-orange-800'
                  : 'text-xs font-medium rounded-full px-2 py-0.5 bg-gray-100 text-gray-600'
              }
            >
              {connected ? 'Connected' : 'Not connected'}
            </span>
          </div>
          <p className="text-sm text-gray-600">
            {connected
              ? 'Your Strava account is linked to GoFast. Training activity history still comes from Garmin when connected.'
              : 'Connect Strava to link your athlete profile. This does not import your full activity history into GoFast.'}
          </p>
          {typeof athlete?.strava_id === 'number' ? (
            <p className="text-xs text-gray-500 font-mono">Strava athlete id: {athlete.strava_id}</p>
          ) : null}
          {connected && athlete?.strava_connected_at != null ? (
            <p className="text-sm text-gray-500">
              Connected since{' '}
              {new Date(String(athlete.strava_connected_at)).toLocaleDateString()}
            </p>
          ) : null}
          <div className="pt-2 space-y-3">
            {connected ? (
              <button
                type="button"
                onClick={handleDisconnect}
                disabled={busy}
                className="w-full py-2.5 px-4 bg-red-600 text-white rounded-lg hover:bg-red-700 disabled:opacity-50 text-sm font-medium"
              >
                {busy ? 'Working…' : 'Disconnect Strava'}
              </button>
            ) : (
              <button
                type="button"
                onClick={handleConnect}
                disabled={busy}
                className="w-full py-2.5 px-4 bg-[#fc4c02] text-white rounded-lg hover:bg-[#e34402] disabled:opacity-50 text-sm font-medium"
              >
                {busy ? 'Connecting…' : 'Connect Strava'}
              </button>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}

function MotionStravaLogo() {
  return (
    <div
      className="flex h-12 w-12 items-center justify-center rounded-lg bg-[#fc4c02] text-white font-bold text-xl"
      aria-hidden
    >
      S
    </div>
  );
}