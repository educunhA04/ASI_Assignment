"use client";

import { useState } from "react";
import { updateNameAction, changePasswordAction } from "./actions";
import { ROLE_LABELS } from "@/lib/accounts/roles";
import type { AppRole } from "@/lib/accounts/roles";

interface SettingsFormProps {
  fullName: string;
  email: string;
  role: AppRole;
}

export default function SettingsForm({ fullName, email, role }: SettingsFormProps) {
  const [nameLoading, setNameLoading] = useState(false);
  const [nameError, setNameError] = useState<string | null>(null);
  const [nameSuccess, setNameSuccess] = useState(false);

  const [pwLoading, setPwLoading] = useState(false);
  const [pwError, setPwError] = useState<string | null>(null);
  const [pwSuccess, setPwSuccess] = useState(false);

  async function handleNameSubmit(formData: FormData) {
    setNameLoading(true);
    setNameError(null);
    setNameSuccess(false);
    const result = await updateNameAction(formData);
    if (result?.error) {
      setNameError(result.error);
    } else {
      setNameSuccess(true);
    }
    setNameLoading(false);
  }

  async function handlePasswordSubmit(formData: FormData) {
    setPwLoading(true);
    setPwError(null);
    setPwSuccess(false);
    const result = await changePasswordAction(formData);
    if (result?.error) {
      setPwError(result.error);
    } else {
      setPwSuccess(true);
    }
    setPwLoading(false);
  }

  return (
    <div className="space-y-10">
      {/* Profile section */}
      <section>
        <h2 className="text-base font-semibold text-ink mb-5">Profile</h2>
        <div className="bg-surface border border-app rounded-2xl p-6 space-y-5 max-w-md">
          <div>
            <label className="block text-xs font-semibold text-muted-c uppercase tracking-widest mb-2">Email</label>
            <input
              type="email"
              value={email}
              disabled
              className="input-field w-full px-4 py-3 text-sm bg-surface border border-app rounded-xl text-ink opacity-50 cursor-not-allowed"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-muted-c uppercase tracking-widest mb-2">Role</label>
            <p className="px-4 py-3 text-sm bg-surface border border-app rounded-xl text-ink opacity-70">
              {ROLE_LABELS[role]}
            </p>
          </div>
          <form action={handleNameSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-muted-c uppercase tracking-widest mb-2">
                Full name
              </label>
              <input
                name="full_name"
                type="text"
                required
                defaultValue={fullName}
                className="input-field w-full px-4 py-3 text-sm bg-surface border border-app rounded-xl text-ink"
                placeholder="Your name"
              />
            </div>

            {nameError && (
              <p className="text-xs text-[var(--accent)] bg-[var(--accent-soft)] border border-app px-4 py-3 rounded-xl">
                {nameError}
              </p>
            )}
            {nameSuccess && (
              <p className="text-xs text-green-400 bg-green-500/10 border border-app px-4 py-3 rounded-xl">
                Name updated successfully.
              </p>
            )}

            <button
              type="submit"
              disabled={nameLoading}
              className="btn-press text-sm font-semibold py-2.5 px-5 rounded-xl transition-colors disabled:opacity-70"
              style={{ background: "var(--accent)", color: "var(--accent-ink)" }}
            >
              {nameLoading ? "Saving…" : "Save"}
            </button>
          </form>
        </div>
      </section>

      {/* Security section */}
      <section>
        <h2 className="text-base font-semibold text-ink mb-5">Security</h2>
        <div className="bg-surface border border-app rounded-2xl p-6 max-w-md">
          <form action={handlePasswordSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-muted-c uppercase tracking-widest mb-2">
                New password
              </label>
              <input
                name="password"
                type="password"
                required
                autoComplete="new-password"
                className="input-field w-full px-4 py-3 text-sm bg-surface border border-app rounded-xl text-ink"
                placeholder="••••••••"
              />
            </div>

            {pwError && (
              <p className="text-xs text-[var(--accent)] bg-[var(--accent-soft)] border border-app px-4 py-3 rounded-xl">
                {pwError}
              </p>
            )}
            {pwSuccess && (
              <p className="text-xs text-green-400 bg-green-500/10 border border-app px-4 py-3 rounded-xl">
                Password changed successfully.
              </p>
            )}

            <button
              type="submit"
              disabled={pwLoading}
              className="btn-press text-sm font-semibold py-2.5 px-5 rounded-xl transition-colors disabled:opacity-70"
              style={{ background: "var(--accent)", color: "var(--accent-ink)" }}
            >
              {pwLoading ? "Updating…" : "Change password"}
            </button>
          </form>
        </div>
      </section>
    </div>
  );
}
