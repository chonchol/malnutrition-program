"use client";

import { useEffect, useState } from "react";
import { getUnlockedUser } from "@/lib/offlineVault";
import { syncAssessments } from "@/lib/assessmentSync";
import { useSession } from "@/store/useSession";

export default function OfflineSupport() {
  const { user } = useSession();
  const [online, setOnline] = useState(true);
  const [syncMessage, setSyncMessage] = useState("");
  const [storageWarning, setStorageWarning] = useState("");

  const syncNow = async () => {
    if (!user?.id) return;
    setSyncMessage("Syncing offline data...");
    try {
      await syncAssessments(user.id);
      setSyncMessage("Offline data synchronized.");
      window.dispatchEvent(new Event("assessment-sync-complete"));
    } catch (error) {
      console.error("Manual offline sync failed", error);
      setSyncMessage(`Sync failed: ${error.message}`);
    }
  };

  useEffect(() => {
    const updateStatus = () => setOnline(navigator.onLine);
    const handleOnline = async () => {
      updateStatus();
      const user = getUnlockedUser();
      if (!user) return;
      setSyncMessage("Syncing offline data...");
      try {
        await syncAssessments(user.id);
        setSyncMessage("Offline data synchronized.");
        window.dispatchEvent(new Event("assessment-sync-complete"));
      } catch (error) {
        console.error("Automatic offline sync failed", error);
        setSyncMessage(`Sync failed: ${error.message}`);
      }
    };
    const handleStorageWarning = (event) => {
      setStorageWarning(event.detail || "Offline storage is unavailable.");
    };
    updateStatus();
    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", updateStatus);
    window.addEventListener("offline-storage-warning", handleStorageWarning);

    if (process.env.NODE_ENV === "production" && "serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch((error) => {
        console.error("Service worker registration failed", error);
      });
    }

    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", updateStatus);
      window.removeEventListener("offline-storage-warning", handleStorageWarning);
    };
  }, []);

  return (
    <div
      role="status"
      aria-live="polite"
      className={`fixed bottom-3 right-3 z-50 max-w-[calc(100vw-1.5rem)] rounded-2xl px-3 py-1.5 text-xs font-semibold shadow ${
        online
          ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200"
          : "bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-100"
      }`}
    >
      <p>{online ? "Online" : "Offline · device data only"}{syncMessage && ` · ${syncMessage}`}</p>
      {storageWarning && (
        <p className="mt-1 whitespace-normal font-normal">
          Offline storage warning: {storageWarning}
        </p>
      )}
      {online && user?.id && (
        <button
          type="button"
          onClick={syncNow}
          className="mt-1 underline"
        >
          Sync now
        </button>
      )}
    </div>
  );
}
