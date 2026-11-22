"use client";

import { useState } from "react";
import { joinAction } from "./actions";

interface JoinFormProps {
  token: string;
  inviteDescription: string;
}

export default function JoinForm({ token, inviteDescription }: JoinFormProps) {
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(formData: FormData) {
    setLoading(true);
    setError(null);
    const result = await joinAction(token, formData);
    if (result?.error) {
      setError(result.error);
      setLoading(false);
    }
  }

  return (
    <form action={handleSubmit} className="space-y-4">
      <div className="mb-6 px-4 py-3 rounded-xl bg-surface border border-app">
        <p className="text-xs font-semibold text-muted-c uppercase tracking-widest mb-1">You&apos;re joining as</p>
        <p className="text-sm text-ink font-medium">{inviteDescription}</p>
      </div>

      <div>
        <label className="block text-xs font-semibold text-muted-c uppercase tracking-widest mb-2">
          Full name
        </label>
        <input
          name="full_name"
          type="text"
          required
          autoComplete="name"
          className="input-field w-full px-4 py-3 text-sm bg-surface border border-app rounded-xl text-ink"
          placeholder="Your full name"
        />
      </div>

      <div>
        <label className="block text-xs font-semibold text-muted-c uppercase tracking-widest mb-2">
          Email
        </label>
        <input
          name="email"
          type="email"
          required
          autoComplete="email"
          className="input-field w-full px-4 py-3 text-sm bg-surface border border-app rounded-xl text-ink"
          placeholder="you@example.com"
        />
      </div>

      <div>
        <label className="block text-xs font-semibold text-muted-c uppercase tracking-widest mb-2">
          Password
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

      {error && (
        <p className="text-xs text-[var(--accent)] bg-[var(--accent-soft)] border border-app px-4 py-3 rounded-xl">
          {error}
        </p>
      )}

      <button
        type="submit"
        disabled={loading}
        className="btn-press w-full text-sm font-semibold py-3 px-4 rounded-xl transition-colors mt-2 disabled:opacity-70"
        style={{ background: "var(--accent)", color: "var(--accent-ink)" }}
      >
        {loading ? "Creating account…" : "Create account →"}
      </button>
    </form>
  );
}
