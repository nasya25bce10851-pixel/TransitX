import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';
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
const adminDb = getFirestore(adminApp, firebaseConfig.firestoreDatabaseId || '(default)');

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


/** Create a staff account without signing the current administrator out. */
export async function createStaffAccount({ email, displayName, role, assignedVehicleId = '', assignedRouteId = '', createdBy }) {
  if (!['driver', 'admin'].includes(role)) {
    throw new Error('Staff accounts must use the driver or admin role.');
  }

  const userRecord = await adminAuth.createUser({
    email: email.trim().toLowerCase(),
    displayName: displayName.trim(),
    emailVerified: false,
    disabled: false,
  });

  try {
    await adminDb.collection('users').doc(userRecord.uid).set({
      uid: userRecord.uid,
      email: userRecord.email || email.trim().toLowerCase(),
      displayName: displayName.trim(),
      role,
      assignedVehicleId: role === 'driver' ? assignedVehicleId : '',
      assignedRouteId: role === 'driver' ? assignedRouteId : '',
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });

    if (role === 'admin') {
      await adminDb.collection('admins').doc(userRecord.uid).set({
        uid: userRecord.uid,
        grantedBy: createdBy,
        createdAt: FieldValue.serverTimestamp(),
      });
    }

    const passwordResetLink = await adminAuth.generatePasswordResetLink(userRecord.email);
    return { uid: userRecord.uid, email: userRecord.email, passwordResetLink };
  } catch (error) {
    await adminDb.collection('users').doc(userRecord.uid).delete().catch(() => {});
    await adminDb.collection('admins').doc(userRecord.uid).delete().catch(() => {});
    await adminAuth.deleteUser(userRecord.uid).catch(() => {});
    throw error;
  }
}
