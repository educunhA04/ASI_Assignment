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
        <label className="block text-xs font-semibold text-zinc-400 uppercase tracking-widest mb-2">Email</label>
        <input
          name="email"
          type="email"
          required
          autoComplete="email"
          className="input-field w-full px-4 py-3 text-sm bg-white/5 border border-white/10 rounded-xl text-white placeholder-zinc-600 focus:border-red-500"
          placeholder="you@greenlight.com"
        />
      </div>
      <div>
        <label className="block text-xs font-semibold text-zinc-400 uppercase tracking-widest mb-2">Password</label>
        <input
          name="password"
          type="password"
          required
          autoComplete="current-password"
          className="input-field w-full px-4 py-3 text-sm bg-white/5 border border-white/10 rounded-xl text-white placeholder-zinc-600 focus:border-red-500"
          placeholder="••••••••"
        />
      </div>

      {error && (
        <p className="text-xs text-red-400 bg-red-500/10 border border-red-500/20 px-4 py-3 rounded-xl">
          {error}
        </p>
      )}

      <button
        type="submit"
        disabled={loading}
        className="btn-press w-full text-sm font-semibold text-white py-3 px-4 rounded-xl transition-colors mt-2"
        style={{ background: loading ? "#c53030" : "var(--accent)" }}
      >
        {loading ? "Signing in…" : "Sign in →"}
      </button>
    </form>
  );
}
