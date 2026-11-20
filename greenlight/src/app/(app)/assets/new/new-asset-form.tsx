"use client";

import { useState } from "react";
import { submitAssetAction } from "./actions";

const CHANNELS = ["social", "email", "paid", "web", "in-store", "other"];

interface Props {
  campaigns: { id: string; name: string }[];
  approvalPaths: { id: string; name: string; applies_when: string | null }[];
  defaultCampaignId?: string;
  userId: string;
}

export default function NewAssetForm({ campaigns, defaultCampaignId }: Props) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fileName, setFileName] = useState<string | null>(null);

  async function handleSubmit(formData: FormData) {
    setLoading(true);
    setError(null);
    const result = await submitAssetAction(formData);
    if (result?.error) {
      setError(result.error);
      setLoading(false);
    }
  }

  return (
    <form action={handleSubmit} className="space-y-5">
      <div>
        <label className="block text-sm font-medium text-ink-soft mb-1.5">Asset name</label>
        <input
          name="name"
          required
          className="w-full px-3 py-2.5 text-sm border border-app rounded-lg focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
          placeholder="BF_Hero_Instagram_v1"
        />
        <p className="text-xs text-muted-c mt-1">If the name includes "off", "%", "save" etc., it will be auto-routed through Legal.</p>
      </div>

      <div>
        <label className="block text-sm font-medium text-ink-soft mb-1.5">Campaign</label>
        <select
          name="campaign_id"
          required
          defaultValue={defaultCampaignId ?? ""}
          className="w-full px-3 py-2.5 text-sm border border-app rounded-lg focus:outline-none focus:ring-2 focus:ring-[var(--accent)] bg-surface"
        >
          <option value="" disabled>Select a campaign</option>
          {campaigns.map((c) => (
            <option key={c.id} value={c.id}>{c.name}</option>
          ))}
        </select>
      </div>

      <div>
        <label className="block text-sm font-medium text-ink-soft mb-1.5">Channel</label>
        <select
          name="channel"
          required
          className="w-full px-3 py-2.5 text-sm border border-app rounded-lg focus:outline-none focus:ring-2 focus:ring-[var(--accent)] bg-surface"
        >
          <option value="" disabled>Select a channel</option>
          {CHANNELS.map((c) => (
            <option key={c} value={c} className="capitalize">{c}</option>
          ))}
        </select>
      </div>

      <div>
        <label className="block text-sm font-medium text-ink-soft mb-1.5">Launch date <span className="text-muted-c font-normal">(optional)</span></label>
        <input
          name="launch_date"
          type="date"
          className="w-full px-3 py-2.5 text-sm border border-app rounded-lg focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
        />
      </div>

      <div>
        <label className="block text-sm font-medium text-ink-soft mb-1.5">File</label>
        <label className="flex items-center justify-center w-full border-2 border-dashed border-app rounded-lg p-6 cursor-pointer hover:border-[var(--border-strong)] transition-colors">
          <input
            name="file"
            type="file"
            required
            className="sr-only"
            onChange={(e) => setFileName(e.target.files?.[0]?.name ?? null)}
          />
          <div className="text-center">
            {fileName ? (
              <p className="text-sm font-medium text-ink">{fileName}</p>
            ) : (
              <>
                <p className="text-sm text-muted-c">Click to upload</p>
                <p className="text-xs text-muted-c mt-1">PNG, JPG, PDF, MP4 up to 50MB</p>
              </>
            )}
          </div>
        </label>
      </div>

      {error && <p className="text-sm text-[var(--accent)] bg-red-50 px-3 py-2 rounded-lg">{error}</p>}

      <button
        type="submit"
        disabled={loading}
        className="w-full bg-[var(--accent)] hover:brightness-95 disabled:opacity-60 text-white text-sm font-medium py-2.5 px-4 rounded-lg transition-colors"
      >
        {loading ? "Submitting…" : "Submit for approval"}
      </button>
    </form>
  );
}
