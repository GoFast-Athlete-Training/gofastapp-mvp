"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import TopNav from "@/components/shared/TopNav";
import AthleteSidebar from "@/components/athlete/AthleteSidebar";
import RoutesDiscoverPicker from "@/components/runs/RoutesDiscoverPicker";
import type { SavedRouteSnapshot } from "@/lib/city-run/saved-route-snapshot";

export default function GoRunRoutesDiscoverPage() {
  const router = useRouter();
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const onSelect = (snap: SavedRouteSnapshot) => {
    setSelectedId(snap.routeId);
    router.push(`/routes/${encodeURIComponent(snap.routeId)}`);
  };

  return (
    <div className="min-h-screen bg-gray-50 flex flex-col">
      <TopNav />
      <div className="flex flex-1 overflow-hidden min-w-0">
        <AthleteSidebar />
        <main className="flex-1 overflow-y-auto min-w-0 pb-24 lg:pb-0">
          <div className="max-w-2xl mx-auto px-4 sm:px-6 py-8 space-y-6">
            <div>
              <Link href="/gorun" className="text-sm font-semibold text-orange-700 hover:underline">
                ← Back to Run
              </Link>
              <p className="text-xs font-semibold uppercase tracking-wide text-orange-600 mt-4">Run</p>
              <h1 className="text-2xl font-bold text-gray-900 mt-1">Find a route</h1>
              <p className="text-sm text-gray-600 mt-1">
                Search your saved routes or the catalog. Attach one when you create a meetup invite.
              </p>
            </div>
            <div className="rounded-2xl border border-gray-200 bg-white p-6 shadow-sm">
              <RoutesDiscoverPicker
                selectedRouteId={selectedId}
                onSelect={onSelect}
                onClear={() => setSelectedId(null)}
                routeSearchScope="mine"
              />
              <p className="mt-4 text-xs text-gray-500">
                Need a new path?{" "}
                <Link href="/gorun/routes/new" className="font-semibold text-orange-700 hover:underline">
                  Build a route
                </Link>
                {" · "}
                <Link href="/host-a-run" className="font-semibold text-orange-700 hover:underline">
                  Create meetup invite
                </Link>
              </p>
            </div>
          </div>
        </main>
      </div>
    </div>
  );
}