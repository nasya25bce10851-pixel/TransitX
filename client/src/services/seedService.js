import {
  collection,
  doc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  writeBatch,
} from 'firebase/firestore';
import { OperationType, db, handleFirestoreError } from '../config/firebase';
import {
  SEED_DRIVERS,
  SEED_GPS_RECORDS,
  SEED_NOTIFICATIONS,
  SEED_ORGANIZATIONS,
  SEED_ROUTES,
  SEED_STOPS,
  SEED_TRIPS,
  SEED_VEHICLES,
} from '../data/seedDataset';
import { validateSeedBundle } from '../utils/validators';
import { seedRealtimeGpsRecords } from './gpsRealtimeService';

export const SEED_BUNDLE = {
  organizations: SEED_ORGANIZATIONS,
  routes: SEED_ROUTES,
  stops: SEED_STOPS,
  drivers: SEED_DRIVERS,
  vehicles: SEED_VEHICLES,
  trips: SEED_TRIPS,
  notifications: SEED_NOTIFICATIONS,
  gpsRecords: SEED_GPS_RECORDS,
};

async function getExistingIdSet(collectionName) {
  try {
    const snap = await getDocs(query(collection(db, collectionName), limit(200)));
    return new Set(snap.docs.map((d) => d.id));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, collectionName);
    return new Set();
  }
}

async function seedCollectionIdempotently(collectionName, items, buildPayload) {
  const existingIds = await getExistingIdSet(collectionName);
  const toCreate = items.filter((item) => !existingIds.has(item.id));
  const skipped = items.length - toCreate.length;

  if (toCreate.length === 0) {
    return { collection: collectionName, total: items.length, created: 0, skipped };
  }

  // Firestore writeBatch limit is 500 ops; chunk safely at 250
  for (let i = 0; i < toCreate.length; i += 250) {
    const slice = toCreate.slice(i, i + 250);
    const batch = writeBatch(db);
    for (const item of slice) {
      batch.set(doc(db, collectionName, item.id), buildPayload(item));
    }
    try {
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, collectionName);
    }
  }

  return {
    collection: collectionName,
    total: items.length,
    created: toCreate.length,
    skipped,
  };
}

/**
 * Idempotently validates and imports all TransitX Stage 4 sample collections in
 * topological dependency order so Firestore relational existence checks pass
 * and repeated runs create zero duplicate documents.
 */
export async function runSafeSeedImport() {
  const validation = validateSeedBundle(SEED_BUNDLE);
  if (!validation.valid) {
    throw new Error(`Seed validation blocked write: ${validation.errors.slice(0, 3).join(' | ')}`);
  }

  const results = [];

  // Tier 1: Organizations (required by routes, drivers, vehicles security rules)
  results.push(
    await seedCollectionIdempotently('organizations', SEED_ORGANIZATIONS, (org) => ({
      ...org,
      updatedAt: serverTimestamp(),
    }))
  );

  // Tier 2: Routes and Stops
  results.push(
    await seedCollectionIdempotently('routes', SEED_ROUTES, (route) => ({
      ...route,
      updatedAt: serverTimestamp(),
    }))
  );

  results.push(
    await seedCollectionIdempotently('stops', SEED_STOPS, (stop) => ({
      ...stop,
      updatedAt: serverTimestamp(),
    }))
  );

  // Tier 3: Drivers and Vehicles
  results.push(
    await seedCollectionIdempotently('drivers', SEED_DRIVERS, (driver) => ({
      ...driver,
      updatedAt: serverTimestamp(),
    }))
  );

  results.push(
    await seedCollectionIdempotently('vehicles', SEED_VEHICLES, (vehicle) => ({
      ...vehicle,
      updatedAt: serverTimestamp(),
    }))
  );

  // Tier 4: Trips (requires vehicles and routes to exist) and Notifications
  results.push(
    await seedCollectionIdempotently('trips', SEED_TRIPS, (trip) => ({
      ...trip,
      startedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    }))
  );

  results.push(
    await seedCollectionIdempotently('notifications', SEED_NOTIFICATIONS, (note) => ({
      ...note,
      createdAt: serverTimestamp(),
    }))
  );

  // Tier 5: Realtime Database simulated GPS coordinates (if configured)
  const rtdbResult = await seedRealtimeGpsRecords(SEED_GPS_RECORDS);

  return {
    validated: true,
    firestore: results,
    realtimeDb: rtdbResult,
    completedAt: new Date().toISOString(),
  };
}

/**
 * Reads current live counts across all 8 documented Firestore collections.
 */
export async function fetchFirestoreCollectionSummary() {
  const collections = [
    'users',
    'organizations',
    'routes',
    'stops',
    'drivers',
    'vehicles',
    'trips',
    'notifications',
  ];

  const entries = await Promise.all(
    collections.map(async (name) => {
      try {
        const snap = await getDocs(query(collection(db, name), limit(100)));
        const docs = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
        const sampleCount = docs.filter((d) => d.isSampleData === true).length;
        return [name, { count: docs.length, sampleCount, docs }];
      } catch (err) {
        return [
          name,
          {
            count: 0,
            sampleCount: 0,
            docs: [],
            error: err instanceof Error ? err.message : 'Unable to read collection',
          },
        ];
      }
    })
  );

  return Object.fromEntries(entries);
}
