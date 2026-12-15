"use client";

import { useState } from "react";
import { REVIEWER_TYPES, REVIEWER_TYPE_LABELS } from "@/lib/accounts/roles";
import { createApprovalPathAction } from "./actions";

interface Step { reviewer_type: string; sla_hours: number }

export default function NewPathForm() {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [steps, setSteps] = useState<Step[]>([{ reviewer_type: "brand", sla_hours: 24 }]);

  function addStep() { setSteps([...steps, { reviewer_type: "legal", sla_hours: 48 }]); }
  function removeStep(i: number) { setSteps(steps.filter((_, idx) => idx !== i)); }
  function updateStep(i: number, field: keyof Step, value: string | number) {
    setSteps(steps.map((s, idx) => idx === i ? { ...s, [field]: value } : s));
  }

  async function handleSubmit(formData: FormData) {
    setLoading(true);
    setError(null);
    formData.set("steps", JSON.stringify(steps));
    const result = await createApprovalPathAction(formData);
    setLoading(false);
    if (result?.error) { setError(result.error); return; }
    setOpen(false);
    setSteps([{ reviewer_type: "brand", sla_hours: 24 }]);
  }

  return (
    <>
      <button onClick={() => setOpen(true)} className="text-sm font-medium text-white bg-[var(--accent)] hover:brightness-95 px-4 py-2 rounded-lg transition-colors">
        + New path
      </button>

      {open && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-4">
          <div className="bg-surface rounded-2xl w-full max-w-lg p-6 shadow-xl max-h-screen overflow-y-auto">
            <h2 className="text-lg font-bold text-ink mb-5">New approval path</h2>
            <form action={handleSubmit} className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-ink-soft mb-1.5">Name</label>
                <input name="name" required className="w-full px-3 py-2.5 text-sm border border-app rounded-lg focus:outline-none focus:ring-2 focus:ring-[var(--accent)]" placeholder="Promo with price claim" />
              </div>
              <div>
                <label className="block text-sm font-medium text-ink-soft mb-1.5">Description</label>
                <input name="description" className="w-full px-3 py-2.5 text-sm border border-app rounded-lg focus:outline-none focus:ring-2 focus:ring-[var(--accent)]" placeholder="Optional" />
              </div>
              <div>
                <label className="block text-sm font-medium text-ink-soft mb-1.5">Auto-applies when <span className="font-normal text-muted-c">(keywords in asset name)</span></label>
                <input name="applies_when" className="w-full px-3 py-2.5 text-sm border border-app rounded-lg focus:outline-none focus:ring-2 focus:ring-[var(--accent)]" placeholder="%, off, save, discount" />
              </div>

              <div>
                <div className="flex items-center justify-between mb-2">
                  <label className="text-sm font-medium text-ink-soft">Steps</label>
                  <button type="button" onClick={addStep} className="text-xs text-[var(--accent)] hover:underline">+ Add step</button>
                </div>
                <div className="space-y-2">
                  {steps.map((step, i) => (
                    <div key={i} className="flex items-center gap-2">
                      <span className="text-xs text-muted-c w-4">{i + 1}</span>
                      <select
                        value={step.reviewer_type}
                        onChange={(e) => updateStep(i, "reviewer_type", e.target.value)}
                        className="flex-1 px-3 py-2 text-sm border border-app rounded-lg focus:outline-none focus:ring-2 focus:ring-[var(--accent)] bg-surface"
                      >
                        {REVIEWER_TYPES.map((t) => <option key={t} value={t}>{REVIEWER_TYPE_LABELS[t]}</option>)}
                      </select>
                      <div className="flex items-center gap-1">
                        <input
                          type="number"
                          value={step.sla_hours}
                          min={1}
                          onChange={(e) => updateStep(i, "sla_hours", parseInt(e.target.value))}
                          className="w-16 px-2 py-2 text-sm border border-app rounded-lg focus:outline-none focus:ring-2 focus:ring-[var(--accent)] text-center"
                        />
                        <span className="text-xs text-muted-c">h</span>
                      </div>
                      {steps.length > 1 && (
                        <button type="button" onClick={() => removeStep(i)} className="text-muted-c hover:text-red-500">×</button>
                      )}
                    </div>
                  ))}
                </div>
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
