// src/lib/firebase.js  [codebase: waterfront-racer]
// All-time leaderboard and visitor counter on Firebase (Cloud Firestore), straight from the browser.
// The web config below is public by design; firestore.rules decides what anyone may read or write.
// Set the VITE_FIREBASE_* values in .env (see .env.example and FIREBASE_SETUP.md). Without them
// `enabled` is false and the page keeps times on the player's own device.
import { initializeApp } from 'firebase/app';
import {
  initializeFirestore,
  collection,
  addDoc,
  query,
  where,
  orderBy,
  limit,
  getDocs,
  getCountFromServer,
  doc,
  getDoc,
  setDoc,
  increment,
  serverTimestamp
} from 'firebase/firestore';

const cfg = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID
};

export const enabled = !!(cfg.apiKey && cfg.projectId);
// long-polling fallback: some networks, proxies and antivirus web shields block Firestore's
// streaming connection, which shows up as "the client is offline"
const db = enabled ? initializeFirestore(initializeApp(cfg), { experimentalAutoDetectLongPolling: true }) : null;

/** reject if Firebase doesn't answer in time (an offline Firestore would otherwise wait forever) */
const timeout = (p, ms = 7000) =>
  Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error('Firebase did not answer in time — check the database exists and .env')), ms))]);
export let status = enabled ? 'connecting' : 'not set up';

/** top 20 for one circuit and race length */
export async function topScores(layout, laps) {
  if (!db) return null;
  const q = query(collection(db, 'leaderboard'), where('layout', '==', layout), where('laps', '==', laps), orderBy('time_ms'), limit(20));
  const snap = await timeout(getDocs(q));
  status = 'online';
  return snap.docs.map((d) => {
    const r = d.data();
    return { ...r, created_at: r.created_at?.toDate?.().toISOString() ?? new Date().toISOString() };
  });
}

/** save a time; resolves to its rank on that board */
export async function submitScore({ initials, time_ms, layout, laps, car, year }) {
  if (!db) return null;
  await timeout(addDoc(collection(db, 'leaderboard'), { initials, time_ms, layout, laps, car, year, created_at: serverTimestamp() }));
  status = 'online';
  const faster = await timeout(getCountFromServer(
    query(collection(db, 'leaderboard'), where('layout', '==', layout), where('laps', '==', laps), where('time_ms', '<', time_ms))
  ));
  return faster.data().count + 1;
}

/**
 * Count this visit: stats/visits holds { total, unique }, stats/day-YYYY-MM-DD holds { total }.
 * `first` = this device has never visited before. Resolves to { total, unique, today }.
 */
export async function logVisit(first, count = true) {
  if (!db) return null;
  const day = new Date().toISOString().slice(0, 10);
  const all = doc(db, 'stats', 'visits');
  const today = doc(db, 'stats', `day-${day}`);
  try {
    if (count) {
      await timeout(setDoc(all, { total: increment(1), unique: increment(first ? 1 : 0) }, { merge: true }));
      await timeout(setDoc(today, { total: increment(1) }, { merge: true }));
    }
    var [a, t] = await timeout(Promise.all([getDoc(all), getDoc(today)]));
    status = 'online';
  } catch (e) {
    status = 'offline';
    throw e;
  }
  return { total: a.data()?.total ?? 0, unique: a.data()?.unique ?? 0, today: t.data()?.total ?? 0 };
}
