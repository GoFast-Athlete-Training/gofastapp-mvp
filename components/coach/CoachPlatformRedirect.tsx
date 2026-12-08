'use client';

import { useEffect } from 'react';
import { coachPlatformUrl } from '@/lib/coach-platform-redirect';

export default function CoachPlatformRedirect({ to = '/dashboard' }: { to?: string }) {
  useEffect(() => {
    window.location.replace(coachPlatformUrl(to));
  }, [to]);

  return (
    <div className="min-h-screen bg-slate-100 flex items-center justify-center">
      <p className="text-slate-600 text-sm">Redirecting to Coach Platform…</p>
    </div>
  );
}