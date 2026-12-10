import { useCallback, useEffect, useMemo, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import {
  buildEnrichedTransitState,
  fetchPassengerTransitSnapshot,
  markNotificationRead,
  subscribePassengerGps,
} from '../services/passengerDataService';
import { realtimeTrackingEngine } from '../services/realtimeTrackingEngine';

export function usePassengerTransit({ includePrivate = false } = {}) {
  const { firebaseUser, role } = useAuth();
  const [snapshot, setSnapshot] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [rtdbState, setRtdbState] = useState({ configured: false, records: {}, journeyHistory: {} });
  const [forceGpsUnavailable, setForceGpsUnavailable] = useState(false);

  const loadSnapshot = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const next = await fetchPassengerTransitSnapshot({
        role: role || 'passenger',
        userUid: firebaseUser?.uid || null,
        includePrivate,
      });
      setSnapshot(next);
      if (next.firestoreError && !next.routes.length) {
        setError(next.firestoreError);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load transit data.');
    } finally {
      setLoading(false);
    }
  }, [role, firebaseUser?.uid, includePrivate]);

  useEffect(() => {
    loadSnapshot();
  }, [loadSnapshot]);

  useEffect(() => {
    const unsubscribe = subscribePassengerGps(
      (nextRtdb) => setRtdbState(nextRtdb),
      () => {
        setRtdbState({ configured: false, records: {} });
      }
    );
    return () => unsubscribe();
  }, []);

  const transit = useMemo(
    () =>
      buildEnrichedTransitState({
        snapshot,
        rtdbState,
        forceGpsUnavailable,
      }),
    [snapshot, rtdbState, forceGpsUnavailable]
  );

  const handleMarkRead = useCallback(
    async (notification) => {
      await markNotificationRead(notification, firebaseUser?.uid || null);
      setSnapshot((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          notifications: prev.notifications.map((n) =>
            n.id === notification.id ? { ...n, read: true } : n
          ),
        };
      });
    },
    [firebaseUser?.uid]
  );

  const handleMarkAllRead = useCallback(async () => {
    const list = snapshot?.notifications || [];
    for (const item of list) {
      if (!item.read) {
        await markNotificationRead(item, firebaseUser?.uid || null);
      }
    }
    setSnapshot((prev) =>
      prev
        ? {
            ...prev,
            notifications: prev.notifications.map((n) => ({ ...n, read: true })),
          }
        : prev
    );
  }, [snapshot, firebaseUser?.uid]);

  const reconnectNow = useCallback(() => realtimeTrackingEngine.reconnectNow(), []);

  return {
    loading,
    error,
    reload: loadSnapshot,
    reconnectNow,
    snapshot,
    rtdbState,
    transit,
    forceGpsUnavailable,
    setForceGpsUnavailable,
    markRead: handleMarkRead,
    markAllRead: handleMarkAllRead,
  };
}
