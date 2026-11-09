"use client";

import { useState } from "react";
import { createApprovalPathAction } from "./actions";

const REVIEWER_TYPES = ["brand", "legal", "exec"];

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
      <button onClick={() => setOpen(true)} className="text-sm font-medium text-white bg-red-600 hover:bg-red-700 px-4 py-2 rounded-lg transition-colors">
        + New path
      </button>

      {open && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl w-full max-w-lg p-6 shadow-xl max-h-screen overflow-y-auto">
            <h2 className="text-lg font-bold text-gray-900 mb-5">New approval path</h2>
            <form action={handleSubmit} className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1.5">Name</label>
                <input name="name" required className="w-full px-3 py-2.5 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-red-500" placeholder="Promo with price claim" />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1.5">Description</label>
                <input name="description" className="w-full px-3 py-2.5 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-red-500" placeholder="Optional" />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1.5">Auto-applies when <span className="font-normal text-gray-400">(keywords in asset name)</span></label>
                <input name="applies_when" className="w-full px-3 py-2.5 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-red-500" placeholder="%, off, save, discount" />
              </div>

              <div>
                <div className="flex items-center justify-between mb-2">
                  <label className="text-sm font-medium text-gray-700">Steps</label>
                  <button type="button" onClick={addStep} className="text-xs text-red-600 hover:underline">+ Add step</button>
                </div>
                <div className="space-y-2">
                  {steps.map((step, i) => (
                    <div key={i} className="flex items-center gap-2">
                      <span className="text-xs text-gray-400 w-4">{i + 1}</span>
                      <select
                        value={step.reviewer_type}
                        onChange={(e) => updateStep(i, "reviewer_type", e.target.value)}
                        className="flex-1 px-3 py-2 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-red-500 bg-white"
                      >
                        {REVIEWER_TYPES.map((t) => <option key={t} value={t} className="capitalize">{t}</option>)}
                      </select>
                      <div className="flex items-center gap-1">
                        <input
                          type="number"
                          value={step.sla_hours}
                          min={1}
                          onChange={(e) => updateStep(i, "sla_hours", parseInt(e.target.value))}
                          className="w-16 px-2 py-2 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-red-500 text-center"
                        />
                        <span className="text-xs text-gray-400">h</span>
                      </div>
                      {steps.length > 1 && (
                        <button type="button" onClick={() => removeStep(i)} className="text-gray-300 hover:text-red-500">×</button>
                      )}
                    </div>
                  ))}
                </div>
              </div>

              {error && <p className="text-sm text-red-600 bg-red-50 px-3 py-2 rounded-lg">{error}</p>}
              <div className="flex gap-3 pt-2">
                <button type="button" onClick={() => setOpen(false)} className="flex-1 px-4 py-2.5 text-sm font-medium text-gray-700 border border-gray-300 rounded-lg hover:bg-gray-50">Cancel</button>
                <button type="submit" disabled={loading} className="flex-1 px-4 py-2.5 text-sm font-medium text-white bg-red-600 hover:bg-red-700 disabled:opacity-60 rounded-lg">{loading ? "Creating…" : "Create"}</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
