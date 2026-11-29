import { create } from "zustand";
import { getUnlockedUser, lockOfflineVault } from "@/lib/offlineVault";

export const useSession = create((set, get) => ({
  user: null,
  loading: false,
  offlineSession: false,
  setUser: (user, offlineSession = false) => set({ user, offlineSession }),
  fetchUser: async () => {
    set({ loading: true });
    try {
      const res = await fetch("/api/auth/me");
      if (!res.ok) {
        const canUseOfflineSession =
          get().offlineSession ||
          (typeof navigator !== "undefined" && !navigator.onLine) ||
          res.status >= 500;
        const offlineUser = canUseOfflineSession ? getUnlockedUser() : null;
        set({
          user: offlineUser,
          offlineSession: Boolean(offlineUser && canUseOfflineSession),
          loading: false,
        });
        return offlineUser;
      }
      const data = await res.json();
      set({ user: data.user, offlineSession: false, loading: false });
      return data.user;
    } catch (error) {
      const offlineUser = getUnlockedUser();
      set({
        user: offlineUser,
        offlineSession: Boolean(offlineUser),
        loading: false,
      });
      return offlineUser;
    }
  },
  logout: async () => {
    try {
      await fetch("/api/auth/login", { method: "DELETE" });
    } catch (error) {
      if (typeof navigator !== "undefined" && navigator.onLine) throw error;
    } finally {
      lockOfflineVault();
      set({ user: null, offlineSession: false });
    }
  },
}));
