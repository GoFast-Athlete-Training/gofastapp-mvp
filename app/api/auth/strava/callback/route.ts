export const dynamic = 'force-dynamic';

import { NextResponse } from 'next/server';
import { completeStravaOAuth } from '@/lib/strava-oauth';
import { prisma } from '@/lib/prisma';

/**
 * GET /api/auth/strava/callback?code=XXX&state=athleteId&scope=...
 */
export async function GET(request: Request) {
  const returnErrorHtml = (errorMsg: string) => {
    const safeMsg = errorMsg.replace(/'/g, "\\'").replace(/</g, '&lt;');
    const html = `
      <!DOCTYPE html>
      <html>
        <head><title>Strava Connection Failed</title></head>
        <body>
          <h1>Connection Failed</h1>
          <p>${safeMsg}</p>
          <script>
            if (window.opener) {
              window.opener.postMessage({ type: 'STRAVA_OAUTH_ERROR', error: '${safeMsg.replace(/'/g, "\\'")}' }, '*');
              setTimeout(() => { window.close(); }, 1000);
            }
          </script>
        </body>
      </html>
    `;
    return new NextResponse(html, { headers: { 'Content-Type': 'text/html' } });
  };

  try {
    const searchParams = new URL(request.url).searchParams;
    const code = searchParams.get('code');
    const state = searchParams.get('state');
    const error = searchParams.get('error');
    const scope = searchParams.get('scope');
    const athleteId = state;

    if (error) {
      console.error(`❌ OAuth error from Strava: ${error}`);
      return returnErrorHtml(`OAuth error: ${error}`);
    }

    if (!athleteId?.trim()) {
      return returnErrorHtml('Missing athlete ID');
    }

    if (!code) {
      return returnErrorHtml('Missing authorization code');
    }

    const athlete = await prisma.athlete.findUnique({
      where: { id: athleteId },
      select: { id: true },
    });
    if (!athlete) {
      return returnErrorHtml('Unknown athlete');
    }

    const oauthResult = await completeStravaOAuth(athleteId, code, scope);

    if (!oauthResult.success) {
      return returnErrorHtml(oauthResult.error || 'OAuth flow failed');
    }

    const html = `
      <!DOCTYPE html>
      <html>
        <head>
          <title>Strava Connected</title>
          <style>
            body {
              font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
              display: flex;
              align-items: center;
              justify-content: center;
              min-height: 100vh;
              margin: 0;
              background: #f3f4f6;
            }
            .container {
              text-align: center;
              padding: 2rem;
              background: white;
              border-radius: 8px;
              box-shadow: 0 1px 3px rgba(0,0,0,0.1);
            }
            .success { color: #fc4c02; font-size: 1.5rem; margin-bottom: 1rem; }
          </style>
        </head>
        <body>
          <div class="container">
            <div class="success">✓</div>
            <h1>Strava Connected Successfully!</h1>
            <p>This window will close automatically...</p>
          </div>
          <script>
            if (window.opener) {
              window.opener.postMessage({ type: 'STRAVA_OAUTH_SUCCESS' }, '*');
              setTimeout(() => { window.close(); }, 1000);
            } else {
              setTimeout(() => { window.location.href = '/settings/strava?connected=1'; }, 1500);
            }
          </script>
        </body>
      </html>
    `;
    return new NextResponse(html, { headers: { 'Content-Type': 'text/html' } });
  } catch (err: unknown) {
    console.error('❌ Strava callback error:', err);
    const errorMessage = err instanceof Error ? err.message : 'Callback failed';
    return returnErrorHtml(errorMessage);
  }
}