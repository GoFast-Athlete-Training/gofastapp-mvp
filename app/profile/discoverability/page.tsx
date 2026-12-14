"use client";

import api from "@/lib/api";
import Link from "next/link";
import { MapPin, Camera, AtSign, FileText } from "lucide-react";
import { useCallback, useEffect, useState } from "react";

type ProfileRow = {
  profileDiscoverability?: "PRIVATE" | "PUBLIC";
  isGoFastWithMe?: boolean;
};

export default function ProfileDiscoverabilityPage() {
  const [discoverability, setDiscoverability] = useState<"PRIVATE" | "PUBLIC">("PRIVATE");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get("/me/profile");
      const data = res.data as { profile?: ProfileRow };
      const d = data.profile?.profileDiscoverability;
      if (d === "PUBLIC" || d === "PRIVATE") setDiscoverability(d);
    } catch {
      setStatus("Could not load findability settings.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function save(next: "PRIVATE" | "PUBLIC") {
    setSaving(true);
    setStatus(null);
    setDiscoverability(next);
    try {
      await api.patch("/me/profile", { profileDiscoverability: next });
      setStatus(next === "PUBLIC" ? "You can appear in Find Athletes." : "Hidden from Find Athletes — shared links still work.");
    } catch {
      setStatus("Save failed.");
      await load();
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="max-w-xl">
      <h1 className="text-2xl font-bold text-gray-900 mb-1">Findability</h1>
      <p className="text-sm text-gray-600 mb-6">
        Control whether you appear in <strong>Find Athletes</strong> and location browse. Your GoFast
        page and run RSVPs still work when people click through — this does not turn off your profile.
      </p>

      <fieldset className="mb-8 space-y-3" disabled={loading || saving}>
        <legend className="sr-only">Directory visibility</legend>
        <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-gray-200 bg-white px-4 py-3">
          <input
            type="radio"
            name="discoverability"
            className="mt-1"
            checked={discoverability === "PRIVATE"}
            onChange={() => void save("PRIVATE")}
          />
          <span>
            <span className="font-medium text-gray-900">Private</span>
            <span className="block text-sm text-gray-600">Not listed in Find Athletes. Share your link or show up on runs you join.</span>
          </span>
        </label>
        <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-gray-200 bg-white px-4 py-3">
          <input
            type="radio"
            name="discoverability"
            className="mt-1"
            checked={discoverability === "PUBLIC"}
            onChange={() => void save("PUBLIC")}
          />
          <span>
            <span className="font-medium text-gray-900">Public</span>
            <span className="block text-sm text-gray-600">Eligible for Find Athletes and city filters when your profile is complete.</span>
          </span>
        </label>
      </fieldset>

      {status ? <p className="mb-6 text-sm text-gray-700">{status}</p> : null}

      <p className="text-sm font-medium text-gray-900 mb-3">Profile fields people see</p>
      <ul className="space-y-3 mb-8">
        {[
          { icon: Camera, text: "Profile photo" },
          { icon: FileText, text: "Bio and social links" },
          { icon: MapPin, text: "City and state" },
          { icon: AtSign, text: "GoFast handle" },
        ].map(({ icon: Icon, text }) => (
          <li
            key={text}
            className="flex items-center gap-3 text-gray-800 bg-white rounded-lg border border-gray-200 px-4 py-3"
          >
            <Icon className="h-5 w-5 text-orange-500 shrink-0" />
            {text}
          </li>
        ))}
      </ul>

      <Link
        href="/athlete-edit-profile"
        className="inline-flex items-center justify-center px-5 py-2.5 bg-orange-500 text-white rounded-lg font-semibold hover:bg-orange-600 transition-colors"
      >
        Edit findability fields
      </Link>
    </div>
  );
}