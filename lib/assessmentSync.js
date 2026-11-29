import {
  completeAssessmentSync,
  getAssessments,
  getQueuedAssessments,
  getSyncCursor,
  saveSyncedAssessments,
  setSyncCursor,
} from "@/lib/offlineVault";

const SYNC_BATCH_SIZE = 100;
let syncInFlight = null;

async function readError(response, fallback) {
  const body = await response.json().catch(() => null);
  const validationDetails = Array.isArray(body?.details)
    ? body.details
        .map((detail) => [detail.field, detail.message].filter(Boolean).join(": "))
        .join("; ")
    : "";
  return new Error(
    [body?.error || fallback, validationDetails].filter(Boolean).join(" — ")
  );
}

async function runSyncAssessments(userId) {
  if (!navigator.onLine) return { status: "offline" };

  const queued = getQueuedAssessments(userId);
  for (let offset = 0; offset < queued.length; offset += SYNC_BATCH_SIZE) {
    const batch = queued.slice(offset, offset + SYNC_BATCH_SIZE);
    const response = await fetch("/api/patients/bulk", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ assessments: batch }),
    });
    if (!response.ok) throw await readError(response, "Unable to upload offline assessments.");

    const result = await response.json();
    if (!Array.isArray(result.assessments)) {
      throw new Error("The server returned an invalid sync response.");
    }
    await completeAssessmentSync(userId, result.assessments);
  }

  const savedCursor = await getSyncCursor(userId);
  let cursor = savedCursor;
  let downloaded = 0;
  const downloadedAssessments = [];
  while (true) {
    const params = new URLSearchParams({ limit: String(SYNC_BATCH_SIZE) });
    if (cursor) params.set("afterId", cursor);
    const response = await fetch(`/api/patients/sync?${params.toString()}`);
    if (!response.ok) throw await readError(response, "Unable to download assessments.");

    const result = await response.json();
    if (!Array.isArray(result.assessments)) {
      throw new Error("The server returned an invalid sync response.");
    }
    downloadedAssessments.push(...result.assessments);
    downloaded += result.assessments.length;

    cursor = result.nextCursor || cursor;
    if (!result.hasMore) break;
    if (!result.nextCursor || result.nextCursor === params.get("afterId")) {
      throw new Error("Assessment sync did not advance its pagination cursor.");
    }
  }

  if (downloadedAssessments.length) {
    await saveSyncedAssessments(userId, downloadedAssessments);
  }
  if (cursor !== savedCursor) await setSyncCursor(userId, cursor);

  return { status: "synced", downloaded };
}

export function syncAssessments(userId) {
  const normalizedUserId = String(userId);
  if (syncInFlight) {
    if (syncInFlight.userId !== normalizedUserId) {
      return Promise.reject(new Error("Another account is currently syncing."));
    }
    return syncInFlight.promise;
  }

  const promise = runSyncAssessments(normalizedUserId).finally(() => {
    if (syncInFlight?.promise === promise) syncInFlight = null;
  });
  syncInFlight = { userId: normalizedUserId, promise };
  return promise;
}

export async function loadAssessments(userId) {
  let cached;
  try {
    cached = getAssessments(userId);
  } catch (error) {
    if (!navigator.onLine) throw error;

    const response = await fetch("/api/patients");
    if (!response.ok) throw await readError(response, "Unable to load assessments.");
    const result = await response.json();
    return {
      assessments: result.assessments || [],
      syncError: error,
    };
  }

  if (!navigator.onLine) return { assessments: cached, syncError: null };
  try {
    await syncAssessments(userId);
    return { assessments: getAssessments(userId), syncError: null };
  } catch (syncError) {
    return { assessments: cached, syncError };
  }
}
