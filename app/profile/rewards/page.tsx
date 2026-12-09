"use client";

import Link from "next/link";
import { AthleteRewardsPanel } from "@/components/profile/AthleteRewardsPanel";

export default function ProfileRewardsPage() {
  return (
    <main className="mx-auto max-w-lg px-4 py-8">
      <Link href="/profile" className="text-sm font-medium text-sky-700 hover:underline">
        ← Back to profile
      </Link>
      <h1 className="mt-4 text-2xl font-bold text-neutral-900">Your rewards</h1>
      <p className="mt-2 text-sm text-neutral-600">
        Points from showing up — redeemable for merch soon.
      </p>
      <div className="mt-6">
        <AthleteRewardsPanel hideDetailsLink />
      </div>
    </main>
  );
}