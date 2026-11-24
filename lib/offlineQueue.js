import { get, set, del } from "idb-keyval";

const QUEUE_KEY = "mh-offline-queue";
const ASSESSMENT_DRAFT_KEY_PREFIX = "mh-assessment-draft:";

function getAssessmentDraftKey(userId) {
  if (!userId) throw new Error("A user ID is required for an assessment draft");
  return `${ASSESSMENT_DRAFT_KEY_PREFIX}${userId}`;
}

export async function queueAssessment(data) {
  const current = (await get(QUEUE_KEY)) || [];
  current.push({ ...data, queuedAt: new Date().toISOString() });
  await set(QUEUE_KEY, current);
}

export async function getQueuedAssessments() {
  return ((await get(QUEUE_KEY)) || []).sort(
    (a, b) => new Date(a.queuedAt) - new Date(b.queuedAt)
  );
}

export async function clearQueue() {
  await del(QUEUE_KEY);
}

export async function getAssessmentDraft(userId) {
  return (await get(getAssessmentDraftKey(userId))) || null;
}

export async function saveAssessmentDraft(userId, draft) {
  await set(getAssessmentDraftKey(userId), {
    ...draft,
    updatedAt: new Date().toISOString(),
  });
}

export async function clearAssessmentDraft(userId) {
  await del(getAssessmentDraftKey(userId));
}
