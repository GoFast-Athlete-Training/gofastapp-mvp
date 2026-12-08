'use client';

import { useState } from 'react';
import { Footprints } from 'lucide-react';
import GoFastWithMeStudioCallout from '@/components/gofast-with-me/GoFastWithMeStudioCallout';

type Props = {
  onComplete: () => void;
};

/** Legacy hub step — creator type retired; athlete framing only. */
export default function GoFastWithMeHubOnboarding({ onComplete }: Props) {
  const [saving, setSaving] = useState(false);

  const handleContinue = async () => {
    setSaving(true);
    try {
      onComplete();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mx-auto max-w-2xl space-y-8 py-4">
      <div className="space-y-4">
        <GoFastWithMeStudioCallout titleClassName="text-3xl font-bold text-gray-900 leading-tight" />
        <p className="text-gray-600 text-sm leading-relaxed max-w-xl">
          Share how you train and build the audience that joins your runs and plans. Coaching
          businesses use the Coach Platform separately.
        </p>
      </div>

      <div className="rounded-xl border border-orange-400 bg-orange-50 ring-2 ring-orange-200 p-4">
        <Footprints className="w-5 h-5 text-orange-600 mb-2" />
        <p className="font-semibold text-gray-900">Athlete community page</p>
        <p className="text-xs text-gray-600 mt-1">
          Your public GoFast With Me landing for runners — not your coaching storefront.
        </p>
      </div>

      <button
        type="button"
        disabled={saving}
        onClick={handleContinue}
        className="w-full sm:w-auto bg-orange-500 hover:bg-orange-600 text-white font-semibold px-6 py-3 rounded-xl disabled:opacity-50"
      >
        {saving ? 'Continuing…' : 'Continue to studio'}
      </button>
    </div>
  );
}