import CoachingDiscoverGrid from '@/components/coaching/CoachingDiscoverGrid';

export const dynamic = 'force-dynamic';

export default function FindCoachesPage() {
  return (
    <div className="max-w-3xl mx-auto px-4 py-8 space-y-6">
      <header className="border-b border-slate-200 pb-6">
        <p className="text-xs font-semibold uppercase tracking-wide text-sky-700">Coaching</p>
        <h1 className="text-3xl font-bold text-slate-900 mt-1">Find coaches</h1>
        <p className="text-slate-600 mt-2">
          Human coaches on GoFast — programs, offerings, and pricing.
        </p>
      </header>
      <CoachingDiscoverGrid />
    </div>
  );
}