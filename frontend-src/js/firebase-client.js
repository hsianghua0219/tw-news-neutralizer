/**
 * 純同源 GitHub Pages 靜態模式介面層（保留 window.TonerFirebase 相容簽章）。
 * 所有新聞、議題、系統狀態與 24 小時焦點皆直接由同網域靜態 JSON 提供，
 * 不連線 Cloudflare、不連線 Firestore、不含任何 API Key 或跨網域代理。
 */

export const OperationType = {
  CREATE: "create",
  UPDATE: "update",
  DELETE: "delete",
  LIST: "list",
  GET: "get",
  WRITE: "write",
};

const STATIC_CONFIG = Object.freeze({
  firestoreCacheBaseUrl: "",
  firestoreCacheBucketSec: 0,
  mode: "github-pages-static",
});

export function handleFirestoreError(error, operationType, path) {
  const errInfo = {
    error: error instanceof Error ? error.message : String(error),
    operationType,
    path,
  };
  console.warn("Static Mode Notice:", JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export async function loadFirebaseConfig() {
  return { ...STATIC_CONFIG };
}

export function parseIsoTimestampMs(raw) {
  const s = String(raw || "").trim();
  if (!s) return NaN;
  const ms = Date.parse(s);
  return Number.isFinite(ms) ? ms : NaN;
}

export function toCacheVersionToken(raw) {
  const s = String(raw || "").trim();
  if (!s) return "";
  const digits = s.replace(/\D+/g, "");
  if (digits.length >= 8) return digits.slice(0, 14);
  return s.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 24);
}

export function shouldFetchUnarchivedFromFirestore() {
  return false;
}

export function shouldFetchTopicsFromFirestore() {
  return false;
}

export async function testConnection() {
  return true;
}

export async function fetchTopicsFallback() {
  return [];
}

export async function fetchFirestoreData() {
  return null;
}

if (typeof window !== "undefined") {
  window.TonerFirebase = {
    OperationType,
    handleFirestoreError,
    loadFirebaseConfig,
    parseIsoTimestampMs,
    toCacheVersionToken,
    shouldFetchUnarchivedFromFirestore,
    shouldFetchTopicsFromFirestore,
    testConnection,
    fetchTopicsFallback,
    fetchFirestoreData,
  };
}
