"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import api from "@/lib/api";
import { LocalStorageAPI } from "@/lib/localstorage";

type SpineProfile = {
  tagline?: string | null;
  aboutMe?: string | null;
  whyIRun?: string | null;
  isGoFastWithMe?: boolean;
  commercialProfilePublished?: boolean;
};

export default function ProfileSpineEditorPage() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [publicUrl, setPublicUrl] = useState<string | null>(null);
  const [form, setForm] = useState<SpineProfile>({
    tagline: "",
    aboutMe: "",
    whyIRun: "",
    isGoFastWithMe: false,
    commercialProfilePublished: false,
  });

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const athleteId = LocalStorageAPI.getAthleteId();
      if (!athleteId) {
        router.replace("/welcome");
        return;
      }
      const res = await api.get<{ success?: boolean; profile?: SpineProfile; publicUrl?: string }>(
        "/me/profile",
      );
      if (!res.data?.success || !res.data.profile) {
        setError("Could not load profile.");
        return;
      }
      const p = res.data.profile;
      setForm({
        tagline: p.tagline ?? "",
        aboutMe: p.aboutMe ?? "",
        whyIRun: p.whyIRun ?? "",
        isGoFastWithMe: Boolean(p.isGoFastWithMe),
        commercialProfilePublished: Boolean(p.commercialProfilePublished),
      });
      setPublicUrl(res.data.publicUrl ?? null);
    } catch {
      setError("Could not load profile.");
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    void load();
  }, [load]);

  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      const res = await api.patch("/me/profile", form);
      if (!res.data?.success) {
        setError((res.data as { error?: string })?.error ?? "Save failed.");
        return;
      }
      const data = res.data as { publicUrl?: string };
      if (data.publicUrl) setPublicUrl(data.publicUrl);
    } catch {
      setError("Save failed.");
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-24">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-orange-500" />
      </div>
    );
  }

  return (
    <form
      className="max-w-lg space-y-6 pb-10"
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <header className="space-y-1">
        <Link href="/profile/share" className="text-sm text-sky-700 hover:underline">
          ← Profile & share
        </Link>
        <h1 className="text-2xl font-bold text-gray-900">GoFast With Me profile</h1>
        <p className="text-sm text-gray-600">
          Your public spine on Athlete — slim until you turn on GoFast With Me.
        </p>
        {publicUrl ? (
          <a
            href={publicUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-block text-sm font-semibold text-orange-700 hover:underline"
          >
            View public page →
          </a>
        ) : null}
      </header>

      {error ? <p className="text-sm text-red-600">{error}</p> : null}

      <label className="flex items-start gap-3 rounded-xl border border-gray-200 bg-white p-4">
        <input
          type="checkbox"
          className="mt-1"
          checked={Boolean(form.isGoFastWithMe)}
          onChange={(e) => setForm((f) => ({ ...f, isGoFastWithMe: e.target.checked }))}
        />
        <span>
          <span className="block text-sm font-semibold text-gray-900">GoFast With Me</span>
          <span className="block text-sm text-gray-600">
            Full public page: races, runs, training, and follow. Same URL as your handle.
          </span>
        </span>
      </label>

      <div className="space-y-4">
        <label className="block text-sm">
          <span className="font-medium text-gray-900">Tagline</span>
          <input
            className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2"
            value={form.tagline ?? ""}
            onChange={(e) => setForm((f) => ({ ...f, tagline: e.target.value }))}
          />
        </label>
        <label className="block text-sm">
          <span className="font-medium text-gray-900">About</span>
          <textarea
            className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2 min-h-[100px]"
            value={form.aboutMe ?? ""}
            onChange={(e) => setForm((f) => ({ ...f, aboutMe: e.target.value }))}
          />
        </label>
        <label className="block text-sm">
          <span className="font-medium text-gray-900">Why I run</span>
          <textarea
            className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2 min-h-[80px]"
            value={form.whyIRun ?? ""}
            onChange={(e) => setForm((f) => ({ ...f, whyIRun: e.target.value }))}
          />
        </label>
      </div>

      <label className="flex items-start gap-3 rounded-xl border border-gray-200 bg-gray-50 p-4">
        <input
          type="checkbox"
          className="mt-1"
          checked={Boolean(form.commercialProfilePublished)}
          onChange={(e) =>
            setForm((f) => ({ ...f, commercialProfilePublished: e.target.checked }))
          }
        />
        <span>
          <span className="block text-sm font-semibold text-gray-900">Brand commercial profile</span>
          <span className="block text-sm text-gray-600">
            Lets sponsors see your commercial fields on Engage when they have your code.
          </span>
        </span>
      </label>

      <div className="flex gap-3">
        <button
          type="submit"
          disabled={saving}
          className="rounded-lg bg-orange-500 px-4 py-2 text-sm font-semibold text-white hover:bg-orange-600 disabled:opacity-60"
        >
          {saving ? "Saving…" : "Save"}
        </button>
        <Link
          href="/gofast-contentbuilder"
          className="rounded-lg border border-gray-300 px-4 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-50"
        >
          Creator Landing studio
        </Link>
      </div>
    </form>
  );
}