"use client";

import AdminSidebar from "@/components/AdminSidebar";
import { useSidebarState } from "@/components/useSidebarState";
import { useSession } from "@/store/useSession";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";

export default function UserReportPage() {
  const router = useRouter();
  const { user, fetchUser, logout } = useSession();
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [actionError, setActionError] = useState("");
  const [updatingUserId, setUpdatingUserId] = useState("");
  const [authChecked, setAuthChecked] = useState(false);
  const [sidebarHidden, setSidebarHidden] = useSidebarState();

  const loadUsers = useCallback(async () => {
    setLoading(true);
    setLoadError("");
    try {
      const response = await fetch("/api/admin/users");
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || "Unable to load users");
      }
      setUsers(data.users);
    } catch (error) {
      console.error("Unable to load users:", error);
      setLoadError(error.message || "Unable to load users. Please try again.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const init = async () => {
      await fetchUser();
      setAuthChecked(true);
    };
    init();
  }, [fetchUser]);

  useEffect(() => {
    if (!authChecked) return;
    if (!user) {
      router.push("/auth/login");
    } else if (user.role !== "admin") {
      router.push("/patients/new");
    } else {
      loadUsers();
    }
  }, [authChecked, user, router, loadUsers]);

  const toggleUserStatus = async (targetUser) => {
    setActionError("");
    setUpdatingUserId(targetUser.id);
    try {
      const response = await fetch("/api/admin/users", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: targetUser.id,
          isActive: !targetUser.isActive,
        }),
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || "Unable to update user status");
      }
      setUsers((currentUsers) =>
        currentUsers.map((currentUser) =>
          currentUser.id === data.user.id ? data.user : currentUser
        )
      );
    } catch (error) {
      console.error("Unable to update user status:", error);
      setActionError(error.message || "Unable to update user status. Please try again.");
    } finally {
      setUpdatingUserId("");
    }
  };

  if (!authChecked || !user || user.role !== "admin") {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <p className="text-slate-600 dark:text-slate-300">Loading...</p>
      </div>
    );
  }

  const activeCount = users.filter((account) => account.isActive).length;

  return (
    <main className="min-h-screen">
      <AdminSidebar
        hidden={sidebarHidden}
        onToggle={() => setSidebarHidden((hidden) => !hidden)}
        isAdmin={user.role === "admin"}
        onLogout={async () => {
          await logout();
          router.push("/auth/login");
        }}
      />
      <div
        className={`transition-[margin] duration-200 ${sidebarHidden ? "lg:ml-0" : "lg:ml-64"}`}
      >
        <div className="mx-auto max-w-7xl space-y-6 px-4 py-10">
          <header className="glass rounded-3xl px-6 py-5">
            <p className="text-[11px] font-semibold uppercase tracking-[0.25em] text-emerald-600">
              Admin
            </p>
            <h1 className="mt-1 text-2xl font-semibold text-slate-900 dark:text-slate-100">
              User report
            </h1>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
              View accounts and manage access. {users.length} total, {activeCount} active.
            </p>
          </header>

          {loadError && (
            <div
              role="alert"
              className="flex items-center justify-between gap-4 rounded-2xl bg-rose-50 px-4 py-3 text-sm text-rose-700 dark:bg-rose-950 dark:text-rose-200"
            >
              <span>{loadError}</span>
              <button
                type="button"
                onClick={loadUsers}
                className="shrink-0 font-semibold underline"
              >
                Retry
              </button>
            </div>
          )}
          {actionError && (
            <p
              role="alert"
              className="rounded-2xl bg-rose-50 px-4 py-3 text-sm text-rose-700 dark:bg-rose-950 dark:text-rose-200"
            >
              {actionError}
            </p>
          )}

          <section className="glass overflow-hidden rounded-3xl">
            <div className="overflow-x-auto">
              <table className="min-w-full text-left text-sm">
                <thead className="bg-white/50 dark:bg-slate-900/40">
                  <tr className="text-slate-500 dark:text-slate-300">
                    <th scope="col" className="px-5 py-3 font-medium">Name</th>
                    <th scope="col" className="px-5 py-3 font-medium">Email</th>
                    <th scope="col" className="px-5 py-3 font-medium">Role</th>
                    <th scope="col" className="px-5 py-3 font-medium">Status</th>
                    <th scope="col" className="px-5 py-3 font-medium">Created</th>
                    <th scope="col" className="px-5 py-3 font-medium">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {loading ? (
                    <tr>
                      <td colSpan={6} className="px-5 py-8 text-center text-slate-500 dark:text-slate-300">
                        Loading users...
                      </td>
                    </tr>
                  ) : loadError ? (
                    <tr>
                      <td colSpan={6} className="px-5 py-8 text-center text-slate-500 dark:text-slate-300">
                        Users could not be loaded.
                      </td>
                    </tr>
                  ) : users.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-5 py-8 text-center text-slate-500 dark:text-slate-300">
                        No users found.
                      </td>
                    </tr>
                  ) : (
                    users.map((account) => (
                      <tr
                        key={account.id}
                        className="border-t border-slate-100 dark:border-slate-800"
                      >
                        <td className="px-5 py-3 font-medium text-slate-900 dark:text-slate-100">
                          {account.name}
                        </td>
                        <td className="px-5 py-3 text-slate-700 dark:text-slate-200">
                          {account.email}
                        </td>
                        <td className="px-5 py-3 capitalize text-slate-700 dark:text-slate-200">
                          {account.role}
                        </td>
                        <td className="px-5 py-3">
                          <span
                            className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${
                              account.isActive
                                ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-200"
                                : "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300"
                            }`}
                          >
                            {account.isActive ? "Active" : "Inactive"}
                          </span>
                        </td>
                        <td className="whitespace-nowrap px-5 py-3 text-slate-700 dark:text-slate-200">
                          {account.createdAt
                            ? new Date(account.createdAt).toLocaleDateString()
                            : "-"}
                        </td>
                        <td className="px-5 py-3">
                          <button
                            type="button"
                            onClick={() => toggleUserStatus(account)}
                            disabled={updatingUserId !== ""}
                            className={`rounded-xl px-3 py-2 text-xs font-semibold disabled:cursor-not-allowed disabled:opacity-60 ${
                              account.isActive
                                ? "border border-rose-200 text-rose-700 hover:bg-rose-50 dark:border-rose-900 dark:text-rose-200 dark:hover:bg-rose-950"
                                : "bg-emerald-600 text-white hover:bg-emerald-700"
                            }`}
                          >
                            {updatingUserId === account.id
                              ? "Updating..."
                              : account.isActive
                                ? "Deactivate"
                                : "Activate"}
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      </div>
    </main>
  );
}
