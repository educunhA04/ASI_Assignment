"use client";

import { useState } from "react";
import { loginAction } from "./actions";

export default function LoginForm() {
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(formData: FormData) {
    setLoading(true);
    setError(null);
    const result = await loginAction(formData);
    if (result?.error) {
      setError(result.error);
      setLoading(false);
    }
  }

  return (
    <form action={handleSubmit} className="space-y-4">
      <div>
        <label className="block text-xs font-semibold text-muted-c uppercase tracking-widest mb-2">Email</label>
        <input
          name="email"
          type="email"
          required
          autoComplete="email"
          className="input-field w-full px-4 py-3 text-sm bg-surface border border-app rounded-xl text-ink"
          placeholder="you@greenlight.com"
        />
      </div>
      <div>
        <label className="block text-xs font-semibold text-muted-c uppercase tracking-widest mb-2">Password</label>
        <input
          name="password"
          type="password"
          required
          autoComplete="current-password"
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
        {loading ? "Signing in…" : "Sign in →"}
      </button>
    </form>
  );
}
