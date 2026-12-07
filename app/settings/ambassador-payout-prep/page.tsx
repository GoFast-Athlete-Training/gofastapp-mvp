"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import AthleteAppShell from "@/components/athlete/AthleteAppShell";
import api from "@/lib/api";
import { LocalStorageAPI } from "@/lib/localstorage";

export default function AmbassadorPayoutPrepPage() {
  const router = useRouter();
  const [loginEmail, setLoginEmail] = useState<string | null>(null);
  const [paypalEmail, setPaypalEmail] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const id = LocalStorageAPI.getAthleteId();
    if (!id) {
      router.replace("/welcome");
      return;
    }
    api.get("/me/ambassador-payout-prep").then((res) => {
      if (!res.data?.success) {
        setError(res.data?.error ?? "Could not load");
        return;
      }
      if (!res.data.ambassador) {
        router.replace("/settings");
        return;
      }
      setLoginEmail(res.data.loginEmail ?? null);
      setStatus(res.data.payoutPrepStatus);
      if (res.data.paypalEmail) setPaypalEmail(res.data.paypalEmail);
    });
  }, [router]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const res = await api.patch("/me/ambassador-payout-prep", {
        paypalEmail,
        confirmed: true,
      });
      if (!res.data?.success) throw new Error(res.data?.error ?? "Save failed");
      setStatus(res.data.payoutPrepStatus);
      setConfirmed(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Save failed");
    } finally {
      setSaving(false);
    }
  }

  return (
    <AthleteAppShell>
      <div className="mx-auto max-w-lg px-4 py-8">
        <Link href="/settings" className="text-sm text-sky-600">
          ← Settings
        </Link>
        <h1 className="mt-4 text-2xl font-bold text-gray-900">Get paid via PayPal</h1>
        <p className="mt-2 text-sm text-gray-600">
          Enter the email on your PayPal account. It can be different from your GoFast sign-in email.
        </p>

        {status === "READY" ? (
          <p className="mt-4 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
            PayPal ready — GoFast Accounting can send payouts to this email.
          </p>
        ) : null}

        {error ? <p className="mt-4 text-sm text-red-600">{error}</p> : null}

        <form onSubmit={(e) => void handleSubmit(e)} className="mt-6 space-y-4 rounded-xl border bg-white p-5">
          <div>
            <label className="text-sm font-medium text-gray-700">GoFast account email (not used for payouts)</label>
            <input
              readOnly
              className="mt-1 w-full rounded-lg border bg-gray-50 px-3 py-2 text-sm text-gray-600"
              value={loginEmail ?? ""}
            />
          </div>
          <div>
            <label className="text-sm font-medium text-gray-700">PayPal account email</label>
            <input
              type="email"
              required
              className="mt-1 w-full rounded-lg border px-3 py-2 text-sm"
              value={paypalEmail}
              onChange={(e) => setPaypalEmail(e.target.value)}
              autoComplete="off"
            />
          </div>
          <label className="flex items-start gap-2 text-sm">
            <input
              type="checkbox"
              checked={confirmed}
              onChange={(e) => setConfirmed(e.target.checked)}
              className="mt-1"
            />
            <span>This is the email tied to my PayPal account</span>
          </label>
          <button
            type="submit"
            disabled={saving || !confirmed}
            className="w-full rounded-lg bg-sky-600 py-2.5 text-sm font-semibold text-white disabled:opacity-50"
          >
            {saving ? "Saving…" : "Save PayPal email"}
          </button>
        </form>
      </div>
    </AthleteAppShell>
  );
}