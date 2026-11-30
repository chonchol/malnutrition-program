"use client";

import { useCallback, useSyncExternalStore } from "react";

const STORAGE_KEY = "haefa-sidebar-hidden";
const CHANGE_EVENT = "haefa-sidebar-preference-change";

function subscribe(callback) {
  window.addEventListener("storage", callback);
  window.addEventListener(CHANGE_EVENT, callback);
  return () => {
    window.removeEventListener("storage", callback);
    window.removeEventListener(CHANGE_EVENT, callback);
  };
}

function getSnapshot() {
  return window.localStorage.getItem(STORAGE_KEY) === "true";
}

function getServerSnapshot() {
  return false;
}

export function useSidebarState() {
  const sidebarHidden = useSyncExternalStore(
    subscribe,
    getSnapshot,
    getServerSnapshot
  );
  const setSidebarHidden = useCallback((valueOrUpdater) => {
    const nextValue =
      typeof valueOrUpdater === "function"
        ? valueOrUpdater(getSnapshot())
        : valueOrUpdater;
    window.localStorage.setItem(STORAGE_KEY, String(nextValue));
    window.dispatchEvent(new Event(CHANGE_EVENT));
  }, []);

  return [sidebarHidden, setSidebarHidden];
}
