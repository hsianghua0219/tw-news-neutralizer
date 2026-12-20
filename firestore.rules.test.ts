/**
 * Security Rules Verification Suite ("Dirty Dozen" Payloads)
 * Intended for @firebase/rules-unit-testing against Firestore Emulator.
 * All client-side reads and writes MUST be denied (server-side Service Account only).
 */
import { assertFails, initializeTestEnvironment, RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { doc, getDoc, getDocs, setDoc, updateDoc, deleteDoc, collection, query, limit } from 'firebase/firestore';
import * as fs from 'node:fs';

let testEnv: RulesTestEnvironment;

async function setup() {
  testEnv = await initializeTestEnvironment({
    projectId: 'tw-news-neutralizer-test',
    firestore: {
      rules: fs.readFileSync('firestore.rules', 'utf8'),
    },
  });

  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await setDoc(doc(db, 'articles', 'id_sample1'), {
      fp: '1216_測試新聞_標題',
      date: '26/12/16',
      content_type: 'edition',
      published_at: '2026-12-16T08:00:00+08:00',
      updated_at: '2026-12-16T08:00:00+08:00',
      title: '測試新聞標題',
      category: '社會',
      synced_to_github: '0',
    });
    await setDoc(doc(db, 'topics', 'iss_20261216_1'), {
      id: 'iss_20261216_1',
      category: '政策',
      issue_title: '測試議題',
      updated_at: '2026-12-16T08:00:00+08:00',
      created_at: '2026-12-16T08:00:00+08:00',
      report_count: 2,
    });
    await setDoc(doc(db, 'system_status', 'main'), {
      updated_at: '2026-12-16T08:00:00+08:00',
      edition_total_count: 10,
    });
    await setDoc(doc(db, 'sync_meta', 'last_github_sync_at'), {
      key: 'last_github_sync_at',
      value: '2026-12-16T00:05:00+08:00',
      updated_at: '2026-12-16T00:05:00+08:00',
    });
    await setDoc(doc(db, 'run_logs', '261216_run_0800'), {
      log_id: '261216_run_0800',
      date: '26/12/16',
      slot: 'run_0800',
      mode: 'full',
      recorded_at: '2026-12-16T08:00:00+08:00',
      synced_to_github: '0',
    });
    await setDoc(doc(db, 'topic_pool', 'pool_1'), {
      key: 'pool_1',
      weight: 3.5,
      updated_at: '2026-12-16T08:00:00+08:00',
      item: { title: 'internal' },
    });
    await setDoc(doc(db, 'stage_cache', 'digest_preview_meta'), {
      chunk_key: 'digest_preview_meta',
      value: '{}',
      updated_at: '2026-12-16T08:00:00+08:00',
    });
    await setDoc(doc(db, 'test', 'connection'), { ok: true });
  });
}

async function runDirtyDozenChecks() {
  const anonDb = testEnv.unauthenticatedContext().firestore();
  const authedDb = testEnv.authenticatedContext('attacker_uid', {
    email: 'attacker@example.com',
    email_verified: true,
  }).firestore();

  // Dirty Dozen 1-12: ALL client reads and writes MUST FAIL with PERMISSION_DENIED
  // 1. Unauthenticated article read
  await assertFails(getDoc(doc(anonDb, 'articles', 'id_sample1')));
  await assertFails(getDocs(query(collection(anonDb, 'articles'), limit(20))));
  // 2. Authenticated client article read
  await assertFails(getDoc(doc(authedDb, 'articles', 'id_sample1')));
  await assertFails(getDocs(query(collection(authedDb, 'articles'), limit(20))));
  // 3. Unauthenticated article injection
  await assertFails(setDoc(doc(anonDb, 'articles', 'fake_1'), { fp: 'fake_1', title: 'injected' }));
  // 4. Authenticated client article forgery
  await assertFails(setDoc(doc(authedDb, 'articles', 'fake_2'), { fp: 'fake_2', title: 'forged' }));
  // 5. Sync lock read & tampering
  await assertFails(getDoc(doc(anonDb, 'sync_meta', 'last_github_sync_at')));
  await assertFails(updateDoc(doc(authedDb, 'sync_meta', 'last_github_sync_at'), { value: '1999-01-01' }));
  // 6. System status read & metric spoofing
  await assertFails(getDoc(doc(anonDb, 'system_status', 'main')));
  await assertFails(updateDoc(doc(authedDb, 'system_status', 'main'), { edition_total_count: 99999 }));
  // 7. Topic dossier read & injection
  await assertFails(getDoc(doc(anonDb, 'topics', 'iss_20261216_1')));
  await assertFails(setDoc(doc(authedDb, 'topics', 'iss_fake'), { id: 'iss_fake', issue_title: 'hijack' }));
  // 8. Article deletion
  await assertFails(deleteDoc(doc(authedDb, 'articles', 'id_sample1')));
  // 9. Internal topic_pool scrape
  await assertFails(getDoc(doc(authedDb, 'topic_pool', 'pool_1')));
  await assertFails(getDocs(query(collection(authedDb, 'topic_pool'), limit(5))));
  // 10. Internal run_logs scrape
  await assertFails(getDoc(doc(authedDb, 'run_logs', '261216_run_0800')));
  await assertFails(getDocs(query(collection(authedDb, 'run_logs'), limit(5))));
  // 11. Internal stage_cache scrape
  await assertFails(getDoc(doc(authedDb, 'stage_cache', 'digest_preview_meta')));
  // 12. Unlisted / shadow subcollection & test probe access
  await assertFails(getDoc(doc(anonDb, 'test', 'connection')));
  await assertFails(getDoc(doc(authedDb, 'articles', 'id_sample1', 'comments', 'c1')));
  await assertFails(setDoc(doc(authedDb, 'admin', 'config'), { admin: true }));
}

export { setup, runDirtyDozenChecks };
