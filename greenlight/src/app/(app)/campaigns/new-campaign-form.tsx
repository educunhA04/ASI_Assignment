"use client";

import { useState } from "react";
import { createCampaignAction } from "./actions";

export default function NewCampaignForm() {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(formData: FormData) {
    setLoading(true);
    setError(null);
    const result = await createCampaignAction(formData);
    setLoading(false);
    if (result?.error) { setError(result.error); return; }
    setOpen(false);
  }

  return (
    <>
      <button
        onClick={() => setOpen(true)}
        className="text-sm font-medium text-white bg-[var(--accent)] hover:brightness-95 px-4 py-2 rounded-lg transition-colors"
      >
        + New campaign
      </button>

      {open && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-4">
          <div className="bg-surface rounded-2xl w-full max-w-md p-6 shadow-xl">
            <h2 className="text-lg font-bold text-ink mb-5">New campaign</h2>
            <form action={handleSubmit} className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-ink-soft mb-1.5">Name</label>
                <input name="name" required className="w-full px-3 py-2.5 text-sm border border-app rounded-lg focus:outline-none focus:ring-2 focus:ring-[var(--accent)]" placeholder="Black Friday 2026" />
              </div>
              <div>
                <label className="block text-sm font-medium text-ink-soft mb-1.5">Description</label>
                <input name="description" className="w-full px-3 py-2.5 text-sm border border-app rounded-lg focus:outline-none focus:ring-2 focus:ring-[var(--accent)]" placeholder="Optional" />
              </div>
              <div>
                <label className="block text-sm font-medium text-ink-soft mb-1.5">Launch date</label>
                <input name="launch_date" type="date" required className="w-full px-3 py-2.5 text-sm border border-app rounded-lg focus:outline-none focus:ring-2 focus:ring-[var(--accent)]" />
              </div>
              {error && <p className="text-sm text-[var(--accent)] bg-red-50 px-3 py-2 rounded-lg">{error}</p>}
              <div className="flex gap-3 pt-2">
                <button type="button" onClick={() => setOpen(false)} className="flex-1 px-4 py-2.5 text-sm font-medium text-ink-soft border border-app rounded-lg hover:bg-surface-2">Cancel</button>
                <button type="submit" disabled={loading} className="flex-1 px-4 py-2.5 text-sm font-medium text-white bg-[var(--accent)] hover:brightness-95 disabled:opacity-60 rounded-lg">{loading ? "Creating…" : "Create"}</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
