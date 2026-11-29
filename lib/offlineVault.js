import { del, get, set } from "idb-keyval";

const EMAIL_INDEX_PREFIX = "mh-offline-user:";
const VAULT_KEY_PREFIX = "mh-offline-vault:";
const LEGACY_DRAFT_KEY_PREFIX = "mh-assessment-draft:";
const PBKDF2_ITERATIONS = 210000;

let activeVault = null;
let writeQueue = Promise.resolve();

function getCrypto() {
  if (!globalThis.crypto?.subtle) {
    throw new Error("Secure offline storage is unavailable in this browser.");
  }
  return globalThis.crypto;
}

function toBase64(bytes) {
  let binary = "";
  for (let index = 0; index < bytes.length; index += 1) {
    binary += String.fromCharCode(bytes[index]);
  }
  return btoa(binary);
}

function fromBase64(value) {
  return Uint8Array.from(atob(value), (character) => character.charCodeAt(0));
}

function toHex(bytes) {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function getEmailIndexKey(email) {
  const crypto = getCrypto();
  const normalizedEmail = String(email || "").trim().toLowerCase();
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(normalizedEmail)
  );
  return `${EMAIL_INDEX_PREFIX}${toHex(new Uint8Array(digest))}`;
}

async function deriveKey(password, salt) {
  const crypto = getCrypto();
  const material = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(password),
    "PBKDF2",
    false,
    ["deriveKey"]
  );
  return crypto.subtle.deriveKey(
    {
      name: "PBKDF2",
      salt,
      iterations: PBKDF2_ITERATIONS,
      hash: "SHA-256",
    },
    material,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"]
  );
}

async function encryptSection(value, key) {
  const crypto = getCrypto();
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ciphertext = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    key,
    new TextEncoder().encode(JSON.stringify(value))
  );
  return {
    iv: toBase64(iv),
    ciphertext: toBase64(new Uint8Array(ciphertext)),
  };
}

async function decryptSection(section, key) {
  const crypto = getCrypto();
  const plaintext = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: fromBase64(section.iv) },
    key,
    fromBase64(section.ciphertext)
  );
  return JSON.parse(new TextDecoder().decode(plaintext));
}

function splitVaultData(data) {
  return {
    metadata: {
      user: data.user,
      syncCursor: data.syncCursor,
      lastSyncAt: data.lastSyncAt,
    },
    assessments: data.assessments,
    pending: data.pending,
    drafts: data.drafts,
  };
}

async function decryptVault(record, password) {
  const salt = fromBase64(record.salt);
  const key = await deriveKey(password, salt);
  const sections = {};
  for (const [name, encrypted] of Object.entries(record.sections)) {
    sections[name] = await decryptSection(encrypted, key);
  }
  return {
    key,
    salt,
    record,
    data: {
      ...sections.metadata,
      assessments: sections.assessments,
      pending: sections.pending,
      drafts: sections.drafts,
    },
  };
}

async function saveVault(
  userId,
  data,
  key,
  salt,
  previousRecord,
  previousData,
  changedSections
) {
  const sections = splitVaultData(data);
  const previousSections = previousData ? splitVaultData(previousData) : {};
  const encryptedSections = {};
  for (const [name, value] of Object.entries(sections)) {
    const unchanged = previousRecord?.sections?.[name] && (
      changedSections
        ? !changedSections.includes(name)
        : JSON.stringify(value) === JSON.stringify(previousSections[name])
    );
    encryptedSections[name] = unchanged
      ? previousRecord.sections[name]
      : await encryptSection(value, key);
  }
  const record = {
    version: 2,
    salt: toBase64(salt),
    sections: encryptedSections,
  };
  await set(`${VAULT_KEY_PREFIX}${userId}`, record);
  return record;
}

async function importLegacyDraft(userId, data) {
  const legacyKey = `${LEGACY_DRAFT_KEY_PREFIX}${userId}`;
  const draft = await get(legacyKey);
  if (!draft) return { data, legacyKey: null };
  if (data.drafts.assessment) return { data, legacyKey };

  return {
    data: { ...data, drafts: { ...data.drafts, assessment: draft } },
    legacyKey,
  };
}

function initialVaultData(user) {
  return {
    user: {
      id: String(user.id || user._id),
      name: user.name,
      email: user.email,
      role: user.role,
    },
    assessments: [],
    pending: [],
    drafts: {},
    syncCursor: null,
    lastSyncAt: null,
  };
}

export async function initializeOfflineVault(user, password) {
  const userId = String(user.id || user._id);
  const indexKey = await getEmailIndexKey(user.email);
  const index = await get(indexKey);
  let key;
  let salt;
  let data;
  let previousRecord;
  let previousData;

  if (index) {
    if (index.userId !== userId) {
      throw new Error("The offline account on this device does not match.");
    }

    const record = await get(`${VAULT_KEY_PREFIX}${userId}`);
    if (!record || record.version !== 2) {
      throw new Error("The offline data on this device could not be opened.");
    }

    try {
      const unlocked = await decryptVault(record, password);
      key = unlocked.key;
      salt = unlocked.salt;
      data = unlocked.data;
      previousRecord = unlocked.record;
      previousData = JSON.parse(JSON.stringify(unlocked.data));
    } catch {
      throw new Error(
        "Offline data is locked with a different password. It was not overwritten."
      );
    }
    if (String(data.user?.id) !== userId) {
      throw new Error("The offline account on this device does not match.");
    }
    if (data.user.role !== user.role) {
      data.assessments = [];
      data.syncCursor = null;
    }
    data.user = initialVaultData(user).user;
  } else {
    const crypto = getCrypto();
    salt = crypto.getRandomValues(new Uint8Array(16));
    key = await deriveKey(password, salt);
    data = initialVaultData(user);
  }

  const migrated = await importLegacyDraft(userId, data);
  data = migrated.data;
  const record = await saveVault(
    userId,
    data,
    key,
    salt,
    previousRecord,
    previousData
  );
  if (migrated.legacyKey) await del(migrated.legacyKey);
  await set(indexKey, { userId });
  activeVault = { userId, key, salt, data, record };
  return data.user;
}

export async function unlockOfflineVault(email, password) {
  const indexKey = await getEmailIndexKey(email);
  const index = await get(indexKey);
  if (!index?.userId) {
    throw new Error("This account has not been synced on this device yet.");
  }

  const record = await get(`${VAULT_KEY_PREFIX}${index.userId}`);
  if (!record || record.version !== 2) {
    throw new Error("Offline data is missing or has an unsupported version.");
  }

  let unlocked;
  try {
    unlocked = await decryptVault(record, password);
  } catch {
    throw new Error("Incorrect password or the offline data is damaged.");
  }
  if (
    unlocked.data.user?.email?.toLowerCase() !==
    String(email || "").trim().toLowerCase()
  ) {
    throw new Error("The offline account on this device does not match.");
  }

  const migrated = await importLegacyDraft(index.userId, unlocked.data);
  const data = migrated.data;
  const updatedRecord = await saveVault(
    index.userId,
    data,
    unlocked.key,
    unlocked.salt,
    unlocked.record,
    unlocked.data
  );
  if (migrated.legacyKey) await del(migrated.legacyKey);
  activeVault = {
    userId: index.userId,
    key: unlocked.key,
    salt: unlocked.salt,
    data,
    record: updatedRecord,
  };
  return data.user;
}

export function getUnlockedUser() {
  return activeVault?.data.user || null;
}

export function lockOfflineVault() {
  activeVault = null;
}

export async function forgetOfflineData(email) {
  const indexKey = await getEmailIndexKey(email);
  const index = await get(indexKey);
  if (!index?.userId) return false;

  await del(`${VAULT_KEY_PREFIX}${index.userId}`);
  await del(indexKey);
  await del(`${LEGACY_DRAFT_KEY_PREFIX}${index.userId}`);
  if (activeVault?.userId === index.userId) lockOfflineVault();
  return true;
}

export function createAssessmentClientId() {
  const crypto = getCrypto();
  if (crypto.randomUUID) return crypto.randomUUID();

  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = toHex(bytes);
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function requireActiveVault(userId) {
  if (!activeVault || activeVault.userId !== String(userId)) {
    throw new Error("Unlock this account to access its offline data.");
  }
  return activeVault;
}

async function updateVault(userId, changedSections, update) {
  const operation = writeQueue.catch(() => undefined).then(async () => {
    const vault = requireActiveVault(userId);
    const copy = { ...vault.data };
    for (const section of changedSections) {
      if (section === "assessments" || section === "pending" || section === "drafts") {
        copy[section] = JSON.parse(JSON.stringify(vault.data[section]));
      }
    }
    const next = update(copy) || copy;
    const record = await saveVault(
      vault.userId,
      next,
      vault.key,
      vault.salt,
      vault.record,
      vault.data,
      changedSections
    );
    if (activeVault === vault) {
      vault.data = next;
      vault.record = record;
    }
    return next;
  });
  writeQueue = operation;
  return operation;
}

export function getQueuedAssessments(userId) {
  return requireActiveVault(userId).data.pending
    .slice()
    .sort((a, b) => new Date(a.queuedAt) - new Date(b.queuedAt));
}

export async function queueAssessment(userId, assessment) {
  const clientId = assessment.clientId || createAssessmentClientId();
  const queued = {
    ...assessment,
    clientId,
    queuedAt: new Date().toISOString(),
  };
  await updateVault(userId, ["pending"], (data) => {
    if (!data.pending.some((item) => item.clientId === clientId)) {
      data.pending.push(queued);
    }
  });
  return queued;
}

function mergeAssessments(current, incoming) {
  const byId = new Map(current.map((item) => [String(item._id), item]));
  const byClientId = new Map(
    current.filter((item) => item.clientId).map((item) => [item.clientId, item])
  );
  for (const item of incoming) {
    const existing = (item._id && byId.get(String(item._id))) ||
      (item.clientId && byClientId.get(item.clientId));
    const merged = { ...existing, ...item };
    if (item.syncStatus === "pending" && existing?._id) {
      merged._id = existing._id;
      merged.syncStatus = existing.syncStatus;
    }
    if (merged._id) byId.set(String(merged._id), merged);
    if (merged.clientId) byClientId.set(merged.clientId, merged);
  }
  return Array.from(new Map(
    [...byId.values(), ...byClientId.values()].map((item) => [
      String(item._id || item.clientId),
      item,
    ])
  ).values());
}

export function getAssessments(userId) {
  const data = requireActiveVault(userId).data;
  const localPending = data.pending.map((item) => ({
    ...item,
    _id: item._id || `local-${item.clientId}`,
    createdAt: item.createdAt || item.date || item.queuedAt,
    syncStatus: "pending",
  }));
  return mergeAssessments(data.assessments, localPending).sort(
    (a, b) => new Date(b.createdAt || b.date || b.queuedAt) -
      new Date(a.createdAt || a.date || a.queuedAt)
  );
}

export async function saveSyncedAssessments(userId, assessments) {
  await updateVault(userId, ["assessments"], (data) => {
    data.assessments = mergeAssessments(data.assessments, assessments);
  });
}

export async function completeAssessmentSync(userId, assessments) {
  const syncedClientIds = new Set(
    assessments.map((assessment) => assessment.clientId).filter(Boolean)
  );
  await updateVault(userId, ["assessments", "pending", "metadata"], (data) => {
    data.assessments = mergeAssessments(data.assessments, assessments);
    data.pending = data.pending.filter(
      (assessment) => !syncedClientIds.has(assessment.clientId)
    );
    data.lastSyncAt = new Date().toISOString();
  });
}

export async function getSyncCursor(userId) {
  return requireActiveVault(userId).data.syncCursor;
}

export async function setSyncCursor(userId, cursor) {
  await updateVault(userId, ["metadata"], (data) => {
    data.syncCursor = cursor;
    data.lastSyncAt = new Date().toISOString();
  });
}

export async function getAssessmentDraft(userId) {
  return requireActiveVault(userId).data.drafts.assessment || null;
}

export async function saveAssessmentDraft(userId, draft) {
  await updateVault(userId, ["drafts"], (data) => {
    data.drafts.assessment = {
      ...draft,
      updatedAt: new Date().toISOString(),
    };
  });
}

export async function clearAssessmentDraft(userId) {
  await updateVault(userId, ["drafts"], (data) => {
    delete data.drafts.assessment;
  });
}

export function getAssessmentByNirogId(userId, nirogId) {
  return getAssessments(userId).find(
    (assessment) => assessment.nirogId === nirogId
  ) || null;
}

export function getAssessmentsById(userId, id) {
  return getAssessments(userId).filter(
    (assessment) =>
      assessment.nirogId === id ||
      String(assessment._id) === String(id)
  );
}
