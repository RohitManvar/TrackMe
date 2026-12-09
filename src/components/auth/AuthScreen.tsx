"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, Bell, ShieldCheck, Smartphone, Wallet } from "lucide-react";
import { useSmartSpend, type BootstrapResponse } from "@/components/providers/SmartSpendProvider";

export function AuthScreen() {
  const router = useRouter();
  const { applyBootstrap } = useSmartSpend();
  const [mode, setMode] = useState<"login" | "register">("register");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);

    try {
      const endpoint = mode === "register" ? "/api/auth/register" : "/api/auth/login";
      const payload =
        mode === "register" ? { name: name.trim(), email: email.trim(), password } : { email: email.trim(), password };
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const rawText = await res.text();
      let data: { error?: string } & Partial<BootstrapResponse> = {};
      try {
        data = rawText ? JSON.parse(rawText) : {};
      } catch {
        data = { error: rawText ? `Server error (${res.status}): ${rawText.slice(0, 140)}` : `Server error (${res.status})` };
      }
      if (!res.ok) {
        setError(data.error || `Authentication failed (${res.status})`);
        return;
      }
      await applyBootstrap(data as BootstrapResponse);
      router.push("/");
    } catch {
      setError("Network error. Check your connection and try again.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen flex flex-col justify-center px-4 py-10 sm:px-6 lg:px-8">
      <div className="mx-auto w-full max-w-4xl grid gap-8 lg:grid-cols-[1.1fr_1fr] items-center">
        <div className="space-y-6">
          <div className="inline-flex items-center gap-2.5 rounded-full surface-card px-3.5 py-1.5 text-xs font-medium text-emerald-600 dark:text-emerald-400">
            <span className="h-2 w-2 rounded-full bg-emerald-500" />
            <span>SmartSpend • Daily INR Budget Control</span>
          </div>

          <div className="space-y-3">
            <h1 className="text-3xl sm:text-4xl font-semibold tracking-tight">
              Stay within your <span className="text-emerald-600 dark:text-emerald-400 tabular-nums">₹200</span> daily
              spending limit.
            </h1>
            <p className="text-sm sm:text-base text-[var(--text-secondary)] leading-relaxed">
              Log expenses in under 5 seconds, get smart threshold warnings before overspending, sync offline entries
              automatically, and save intentionally for future purchases.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div className="surface-card rounded-xl p-3.5 flex items-start gap-3">
              <Wallet className="w-4 h-4 text-emerald-500 mt-0.5 shrink-0" />
              <div>
                <p className="font-medium">Midnight IST Reset</p>
                <p className="text-[var(--text-muted)] mt-0.5">Fresh ₹200 daily limit at 12:00 AM Asia/Kolkata.</p>
              </div>
            </div>
            <div className="surface-card rounded-xl p-3.5 flex items-start gap-3">
              <Bell className="w-4 h-4 text-amber-500 mt-0.5 shrink-0" />
              <div>
                <p className="font-medium">Smart Threshold Alerts</p>
                <p className="text-[var(--text-muted)] mt-0.5">Instant alerts at ₹100, ₹150, ₹180, ₹200 &amp; beyond.</p>
              </div>
            </div>
            <div className="surface-card rounded-xl p-3.5 flex items-start gap-3">
              <Smartphone className="w-4 h-4 text-sky-500 mt-0.5 shrink-0" />
              <div>
                <p className="font-medium">Installable Offline PWA</p>
                <p className="text-[var(--text-muted)] mt-0.5">Add expenses offline via IndexedDB &amp; auto-sync later.</p>
              </div>
            </div>
            <div className="surface-card rounded-xl p-3.5 flex items-start gap-3">
              <ShieldCheck className="w-4 h-4 text-violet-500 mt-0.5 shrink-0" />
              <div>
                <p className="font-medium">PostgreSQL Persisted</p>
                <p className="text-[var(--text-muted)] mt-0.5">User-isolated data with JSON &amp; CSV backups.</p>
              </div>
            </div>
          </div>
        </div>

        <div className="surface-card rounded-2xl p-6 sm:p-7 shadow-sm">
          <div className="flex rounded-xl surface-subtle p-1 mb-6">
            <button
              type="button"
              onClick={() => {
                setMode("register");
                setError(null);
              }}
              className={`flex-1 py-2 text-xs font-medium rounded-lg transition-colors ${
                mode === "register"
                  ? "bg-white dark:bg-slate-900 text-[var(--text-primary)] shadow-xs"
                  : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              }`}
            >
              Create Account
            </button>
            <button
              type="button"
              onClick={() => {
                setMode("login");
                setError(null);
              }}
              className={`flex-1 py-2 text-xs font-medium rounded-lg transition-colors ${
                mode === "login"
                  ? "bg-white dark:bg-slate-900 text-[var(--text-primary)] shadow-xs"
                  : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              }`}
            >
              Sign In
            </button>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === "register" && (
              <div>
                <label htmlFor="auth-name" className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
                  Your Name
                </label>
                <input
                  id="auth-name"
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Aarav"
                  className="w-full rounded-xl surface-subtle px-3.5 py-2.5 text-sm outline-none focus:ring-2 focus:ring-emerald-500/40"
                />
              </div>
            )}

            <div>
              <label htmlFor="auth-email" className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
                Email Address
              </label>
              <input
                id="auth-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="w-full rounded-xl surface-subtle px-3.5 py-2.5 text-sm outline-none focus:ring-2 focus:ring-emerald-500/40"
              />
            </div>

            <div>
              <label htmlFor="auth-password" className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
                Password
              </label>
              <input
                id="auth-password"
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Minimum 6 characters"
                className="w-full rounded-xl surface-subtle px-3.5 py-2.5 text-sm outline-none focus:ring-2 focus:ring-emerald-500/40"
              />
            </div>

            {error && (
              <div className="rounded-xl bg-rose-500/10 border border-rose-500/25 px-3.5 py-2.5 text-xs text-rose-600 dark:text-rose-400">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full rounded-xl bg-emerald-600 hover:bg-emerald-500 active:scale-[0.99] text-white font-medium text-sm py-3 px-4 flex items-center justify-center gap-2 transition disabled:opacity-60"
            >
              <span>{submitting ? "Please wait..." : mode === "register" ? "Start Tracking (₹200/day)" : "Sign In"}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
