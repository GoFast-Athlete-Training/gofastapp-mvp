import Link from 'next/link';
import type { ReactNode } from 'react';

export default function CoachingPublicShell({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-screen bg-gradient-to-b from-slate-50 to-white flex flex-col">
      <header className="border-b border-slate-200 bg-white/90 backdrop-blur sticky top-0 z-10">
        <div className="max-w-3xl mx-auto px-4 py-3 flex items-center justify-between gap-4">
          <Link href="/find-coaches" className="text-sm font-semibold text-slate-900">
            GoFast Coaches
          </Link>
          <Link
            href="/explainer"
            className="text-sm font-medium text-sky-700 hover:text-sky-900"
          >
            Athlete sign in
          </Link>
        </div>
      </header>
      <div className="flex-1">{children}</div>
    </div>
  );
}