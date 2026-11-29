"use client";

import { useSession } from "@/store/useSession";
import {
  forgetOfflineData,
  initializeOfflineVault,
  unlockOfflineVault,
} from "@/lib/offlineVault";
import { useRouter } from "next/navigation";
import { useState } from "react";

export default function LoginPage() {
  const router = useRouter();
  const { fetchUser, setUser } = useSession();
  const [form, setForm] = useState({ email: "", password: "" });
  const [error, setError] = useState("");
  const [offlineDataMessage, setOfflineDataMessage] = useState("");
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      if (!navigator.onLine) {
        const offlineUser = await unlockOfflineVault(form.email, form.password);
        setUser(offlineUser, true);
        router.push(offlineUser.role === "admin" ? "/dashboard" : "/patients/new");
        return;
      }

      let res;
      try {
        res = await fetch("/api/auth/login", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(form),
        });
      } catch {
        const offlineUser = await unlockOfflineVault(form.email, form.password);
        setUser(offlineUser, true);
        router.push(offlineUser.role === "admin" ? "/dashboard" : "/patients/new");
        return;
      }
      const data = await res.json();
      if (!res.ok) {
        if (res.status >= 500) {
          try {
            const offlineUser = await unlockOfflineVault(
              form.email,
              form.password
            );
            setUser(offlineUser, true);
            router.push(
              offlineUser.role === "admin" ? "/dashboard" : "/patients/new"
            );
            return;
          } catch {
            setError(data.error || "Authentication service is unavailable.");
            return;
          }
        }
        setError(data.error || "Unable to login");
        return;
      }

      setUser(data.user);
      try {
        await initializeOfflineVault(data.user, form.password);
      } catch (vaultError) {
        console.error("Offline vault could not be unlocked", vaultError);
        window.dispatchEvent(
          new CustomEvent("offline-storage-warning", {
            detail: vaultError.message,
          })
        );
        setError(
          `Signed in online, but offline storage is unavailable: ${vaultError.message}`
        );
      }
      await fetchUser();
      router.push(data.user.role === "admin" ? "/dashboard" : "/patients/new");
    } catch (loginError) {
      setError(loginError.message || "Unable to login");
    } finally {
      setLoading(false);
    }
  };

  const handleForgetOfflineData = async () => {
    setError("");
    setOfflineDataMessage("");
    if (!form.email.trim()) {
      setError("Enter the account email for this device.");
      return;
    }
    const confirmed = window.confirm(
      "Permanently remove this account's encrypted assessments and drafts from this device? Any unsynced assessments will be lost."
    );
    if (!confirmed) return;

    try {
      const removed = await forgetOfflineData(form.email);
      setOfflineDataMessage(
        removed ? "Offline data removed from this device." : "No offline data was found for this account."
      );
    } catch (clearError) {
      setError(`Unable to remove offline data: ${clearError.message}`);
    }
  };

  return (
    <main className="flex min-h-screen items-center justify-center px-4 py-12">
      <div className="glass w-full max-w-md rounded-3xl p-8">
        <div className="mb-6 text-center">
          <p className="text-sm font-semibold uppercase tracking-[0.2em] text-emerald-600">
            Welcome back
          </p>
          <h1 className="text-2xl font-semibold text-slate-900 dark:text-slate-100">Login</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Sign in online once and sync your data. After reloading offline, enter this same email and password to unlock your encrypted local data.
          </p>
        </div>
        <form className="space-y-4" onSubmit={handleSubmit}>
          <div>
            <label className="text-sm font-medium text-slate-700 dark:text-slate-200">Email</label>
            <input
              type="email"
              className="mt-1 w-full rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm text-slate-900 outline-none ring-emerald-100 focus:border-emerald-400 focus:ring-4 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:ring-emerald-900/40"
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              required
            />
          </div>
          <div>
            <label className="text-sm font-medium text-slate-700 dark:text-slate-200">Password</label>
            <input
              type="password"
              className="mt-1 w-full rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm text-slate-900 outline-none ring-emerald-100 focus:border-emerald-400 focus:ring-4 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:ring-emerald-900/40"
              value={form.password}
              onChange={(e) => setForm({ ...form, password: e.target.value })}
              required
            />
          </div>
          {error && (
            <p className="rounded-2xl bg-rose-50 px-3 py-2 text-sm text-rose-600 dark:bg-rose-950/60 dark:text-rose-200">
              {error}
            </p>
          )}
          {offlineDataMessage && (
            <p role="status" className="rounded-2xl bg-emerald-50 px-3 py-2 text-sm text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-200">
              {offlineDataMessage}
            </p>
          )}
          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-2xl bg-linear-to-r from-sky-500 to-emerald-400 px-4 py-3 text-sm font-semibold text-white shadow-lg shadow-emerald-200/60 disabled:opacity-70"
          >
            {loading ? "Signing in..." : "Login"}
          </button>
        </form>
        <button
          type="button"
          onClick={handleForgetOfflineData}
          className="mt-4 w-full text-center text-xs text-slate-500 underline hover:text-rose-600 dark:text-slate-400"
        >
          Forget this account&apos;s offline data on this device
        </button>
        <p className="mt-4 text-center text-sm text-slate-600 dark:text-slate-300">
          Need an account? Contact your administrator.
        </p>
      </div>
    </main>
  );
}
