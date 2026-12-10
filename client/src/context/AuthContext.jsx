import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  GoogleAuthProvider,
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
} from 'firebase/auth';
import { doc, getDoc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { OperationType, auth, db, handleFirestoreError } from '../config/firebase';

const BOOTSTRAPPED_ADMIN_EMAIL = 'thakur.nasya@gmail.com';

const AuthContext = createContext({
  authReady: false,
  firebaseUser: null,
  profile: null,
  role: null,
  authError: null,
  registerWithEmail: async () => {},
  loginWithEmail: async () => {},
  loginWithGoogle: async () => {},
  sendPasswordReset: async () => {},
  logout: async () => {},
  updateUserDisplayName: async () => {},
  refreshProfile: async () => {},
  getIdToken: async () => null,
});

export function mapFirebaseAuthError(error) {
  const code = error?.code || '';
  switch (code) {
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Invalid email or password. Please verify your credentials and try again.';
    case 'auth/email-already-in-use':
      return 'An account with this email address already exists.';
    case 'auth/weak-password':
      return 'Password must be at least 6 characters long.';
    case 'auth/invalid-email':
      return 'Please enter a valid email address.';
    case 'auth/too-many-requests':
      return 'Too many failed attempts. Please wait a moment before trying again.';
    case 'auth/operation-not-allowed':
      return 'Email/Password sign-in is not enabled in the Firebase Console yet. Enable it under Authentication -> Sign-in method, or use Google Sign-In.';
    case 'auth/popup-closed-by-user':
      return 'Sign-in popup was closed before completing authentication.';
    default:
      return error?.message || 'Authentication request failed.';
  }
}

export function AuthProvider({ children }) {
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState(null);
  const [profile, setProfile] = useState(null);
  const [authError, setAuthError] = useState(null);

  const loadOrCreateUserProfile = useCallback(async (user) => {
    const userPath = `users/${user.uid}`;
    const userRef = doc(db, 'users', user.uid);

    let snap;
    try {
      snap = await getDoc(userRef);
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, userPath);
    }

    if (snap.exists()) {
      const data = snap.data();
      const isBootstrapped =
        user.emailVerified &&
        user.email?.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase();
      return {
        ...data,
        role: isBootstrapped ? 'admin' : data.role || 'passenger',
      };
    }

    const isBootstrapped =
      user.emailVerified &&
      user.email?.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase();
    const initialRole = isBootstrapped ? 'admin' : 'passenger';

    const newProfile = {
      uid: user.uid,
      email: user.email || '',
      displayName: user.displayName || user.email?.split('@')[0] || 'TransitX User',
      role: initialRole,
      assignedVehicleId: '',
      assignedRouteId: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    try {
      await setDoc(userRef, newProfile);
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, userPath);
    }

    return {
      ...newProfile,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
  }, []);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      if (!user) {
        setFirebaseUser(null);
        setProfile(null);
        setAuthError(null);
        setAuthReady(true);
        return;
      }

      setFirebaseUser(user);
      try {
        const userProfile = await loadOrCreateUserProfile(user);
        setProfile(userProfile);
        setAuthError(null);
      } catch (err) {
        setAuthError(err instanceof Error ? err.message : 'Unable to load user profile');
        setProfile(null);
      } finally {
        setAuthReady(true);
      }
    });

    return unsubscribe;
  }, [loadOrCreateUserProfile]);

  const registerWithEmail = async ({ email, password, displayName }) => {
    const credential = await createUserWithEmailAndPassword(auth, email.trim(), password);
    const cleanName = displayName.trim();
    if (cleanName) {
      await updateProfile(credential.user, { displayName: cleanName });
    }
    try {
      await sendEmailVerification(credential.user);
    } catch {
      // Verification email delivery may be throttled in test environments
    }
    const created = await loadOrCreateUserProfile(credential.user);
    setProfile(created);
    return created;
  };

  const loginWithEmail = async ({ email, password }) => {
    const credential = await signInWithEmailAndPassword(auth, email.trim(), password);
    const loaded = await loadOrCreateUserProfile(credential.user);
    setProfile(loaded);
    return loaded;
  };

  const loginWithGoogle = async () => {
    const provider = new GoogleAuthProvider();
    const credential = await signInWithPopup(auth, provider);
    const loaded = await loadOrCreateUserProfile(credential.user);
    setProfile(loaded);
    return loaded;
  };

  const sendPasswordReset = async (email) => {
    await sendPasswordResetEmail(auth, email.trim());
  };

  const logout = async () => {
    await signOut(auth);
    setFirebaseUser(null);
    setProfile(null);
  };

  const updateUserDisplayName = async (nextDisplayName) => {
    if (!firebaseUser) return;
    const cleanName = nextDisplayName.trim();
    const userPath = `users/${firebaseUser.uid}`;
    const userRef = doc(db, 'users', firebaseUser.uid);

    await updateProfile(firebaseUser, { displayName: cleanName });

    try {
      await updateDoc(userRef, {
        displayName: cleanName,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, userPath);
    }

    setProfile((prev) => (prev ? { ...prev, displayName: cleanName } : prev));
  };

  const refreshProfile = async () => {
    if (!auth.currentUser) return null;
    const loaded = await loadOrCreateUserProfile(auth.currentUser);
    setProfile(loaded);
    return loaded;
  };

  const getIdToken = async () => {
    if (!auth.currentUser) return null;
    return auth.currentUser.getIdToken();
  };

  return (
    <AuthContext.Provider
      value={{
        authReady,
        firebaseUser,
        profile,
        role: profile?.role || null,
        authError,
        registerWithEmail,
        loginWithEmail,
        loginWithGoogle,
        sendPasswordReset,
        logout,
        updateUserDisplayName,
        refreshProfile,
        getIdToken,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
