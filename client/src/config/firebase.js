import { initializeApp } from 'firebase/app';
import { browserLocalPersistence, getAuth, setPersistence } from 'firebase/auth';
import { getDatabase } from 'firebase/database';
import { doc, getDocFromServer, getFirestore } from 'firebase/firestore';
import firebaseConfig from '@/firebase-applet-config.json';

const app = initializeApp(firebaseConfig);

export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);

const rtdbUrl =
  firebaseConfig.databaseURL ||
  (typeof import.meta !== 'undefined' && import.meta.env?.VITE_FIREBASE_DATABASE_URL
    ? String(import.meta.env.VITE_FIREBASE_DATABASE_URL).trim()
    : '');

let rtdbInstance = null;
if (rtdbUrl) {
  try {
    rtdbInstance = getDatabase(app, rtdbUrl);
  } catch (err) {
    console.warn('Firebase Realtime Database initialization skipped:', err);
  }
}

export const rtdb = rtdbInstance;
export const rtdbDatabaseUrl = rtdbUrl;

export function isRtdbConfigured() {
  return Boolean(rtdbInstance);
}

setPersistence(auth, browserLocalPersistence).catch((err) => {
  console.warn('Unable to set Firebase local auth persistence:', err);
});

export const OperationType = {
  CREATE: 'create',
  UPDATE: 'update',
  DELETE: 'delete',
  LIST: 'list',
  GET: 'get',
  WRITE: 'write',
};

export function handleFirestoreError(error, operationType, path) {
  const errInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid ?? null,
      email: auth.currentUser?.email ?? null,
      emailVerified: auth.currentUser?.emailVerified ?? null,
      isAnonymous: auth.currentUser?.isAnonymous ?? null,
      tenantId: auth.currentUser?.tenantId ?? null,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

testConnection();
