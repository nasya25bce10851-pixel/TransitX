import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const BOOTSTRAPPED_ADMIN_EMAIL = 'thakur.nasya@gmail.com';

function loadFirebaseAppletConfig() {
  const configPath = path.resolve(__dirname, '../../../firebase-applet-config.json');
  if (!fs.existsSync(configPath)) {
    throw new Error('Missing firebase-applet-config.json in project root.');
  }
  const raw = JSON.parse(fs.readFileSync(configPath, 'utf8'));
  if (
    !raw.projectId ||
    raw.projectId === 'remixed-project-id' ||
    raw.firestoreDatabaseId === 'remixed-firestore-database-id'
  ) {
    throw new Error('Firebase project is not provisioned yet.');
  }
  return raw;
}

const firebaseConfig = loadFirebaseAppletConfig();

const adminApp = getApps().length
  ? getApp()
  : initializeApp({
      projectId: firebaseConfig.projectId,
    });

const adminAuth = getAuth(adminApp);

export async function verifyFirebaseToken(idToken) {
  return adminAuth.verifyIdToken(idToken);
}

function decodeFirestoreFields(fields = {}) {
  const out = {};
  for (const [key, val] of Object.entries(fields)) {
    if ('stringValue' in val) out[key] = val.stringValue;
    else if ('booleanValue' in val) out[key] = val.booleanValue;
    else if ('integerValue' in val) out[key] = Number(val.integerValue);
    else if ('doubleValue' in val) out[key] = Number(val.doubleValue);
    else if ('timestampValue' in val) out[key] = val.timestampValue;
  }
  return out;
}

export async function fetchUserProfileWithCallerToken({ uid, email, emailVerified, idToken }) {
  const dbId = firebaseConfig.firestoreDatabaseId || '(default)';
  const baseUrl = `https://firestore.googleapis.com/v1/projects/${firebaseConfig.projectId}/databases/${encodeURIComponent(
    dbId
  )}/documents`;

  const response = await fetch(`${baseUrl}/users/${encodeURIComponent(uid)}`, {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${idToken}`,
      Accept: 'application/json',
    },
  });

  let profile = null;
  if (response.ok) {
    const docJson = await response.json();
    profile = decodeFirestoreFields(docJson.fields);
  }

  let isAdminMarker = false;
  const adminResp = await fetch(`${baseUrl}/admins/${encodeURIComponent(uid)}`, {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${idToken}`,
      Accept: 'application/json',
    },
  });
  if (adminResp.ok) {
    isAdminMarker = true;
  }

  const isBootstrappedAdmin =
    Boolean(emailVerified) && email?.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase();

  let role = profile?.role || 'passenger';
  if (isBootstrappedAdmin || isAdminMarker) {
    role = 'admin';
  }

  return {
    uid,
    email: email || profile?.email || '',
    emailVerified: Boolean(emailVerified),
    displayName: profile?.displayName || email?.split('@')[0] || 'TransitX User',
    role,
    assignedVehicleId: profile?.assignedVehicleId || '',
    assignedRouteId: profile?.assignedRouteId || '',
  };
}
