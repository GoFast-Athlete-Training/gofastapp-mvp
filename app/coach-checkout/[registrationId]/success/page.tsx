'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';

export default function CoachCheckoutSuccessPage() {
  const params = useParams<{ registrationId: string }>();

  return (
    <div className="min-h-screen bg-slate-50 flex items-center justify-center px-4">
      <div className="max-w-md text-center space-y-4">
        <h1 className="text-2xl font-bold text-slate-900">You&apos;re in</h1>
        <p className="text-slate-600">
          Payment succeeded. Your coach will see you on their roster once Stripe confirms the
          charge.
        </p>
        <Link
          href="/"
          className="inline-block rounded-xl bg-slate-900 text-white font-semibold px-5 py-2.5 hover:bg-slate-800"
        >
          Back to GoFast
        </Link>
        {params.registrationId ? (
          <p className="text-xs text-slate-400">Registration {params.registrationId}</p>
        ) : null}
      </div>
    </div>
  );
}
