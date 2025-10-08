// src/lib/firebase.client.ts
import { initializeApp, getApp, getApps, type FirebaseOptions } from "firebase/app";
import { getFirestore, Firestore } from "firebase/firestore";
import {
  getAuth,
  type Auth,
  signInAnonymously,
  signInWithCustomToken,
} from "firebase/auth";
import { getAnalytics, isSupported, type Analytics } from "firebase/analytics";

/** Canvas globals (injected at host time if present) */
declare const __app_id: string | undefined;
declare const __firebase_config: string | undefined;
declare const __initial_auth_token: string | undefined;

/** Your fallback (from Firebase console) */
const EMBEDDED_CONFIG: FirebaseOptions = {
  apiKey: "AIzaSyAF0LnhBk3Jwb7a9NRblDXZJFQqq2CYlVc",
  authDomain: "progressive-leadership-project.firebaseapp.com",
  projectId: "progressive-leadership-project",
  storageBucket: "progressive-leadership-project.firebasestorage.app",
  messagingSenderId: "331051126643",
  appId: "1:331051126643:web:9409171fdf3c2b67c8bf06",
  measurementId: "G-WJ51JCC5W2",
};

function resolveConfig(): FirebaseOptions {
  try {
    if (typeof __firebase_config !== "undefined" && __firebase_config) {
      return JSON.parse(__firebase_config) as FirebaseOptions;
    }
  } catch {
    // fall through
  }
  return EMBEDDED_CONFIG;
}

export const appId: string =
  typeof __app_id !== "undefined" ? __app_id : "default-app-id";

export const initialAuthToken: string | null =
  typeof __initial_auth_token !== "undefined" ? __initial_auth_token : null;

/** Initialize (idempotent) */
const app = getApps().length ? getApp() : initializeApp(resolveConfig());

/** SDKs */
export const db: Firestore = getFirestore(app);
export const auth: Auth = getAuth(app);

/** Analytics only in browser + supported */
export let analytics: Analytics | null = null;
if (typeof window !== "undefined") {
  isSupported().then((ok) => {
    if (ok) analytics = getAnalytics(app);
  });
}

/** Optional helper: guarantees an authenticated user */
export async function ensureSignedIn() {
  const user = auth.currentUser;
  if (user) return user;
  if (initialAuthToken) {
    await signInWithCustomToken(auth, initialAuthToken);
    return auth.currentUser;
  }
  await signInAnonymously(auth);
  return auth.currentUser;
}

/** Common Firestore paths */
export const paths = {
  counter: (id: string) => `artifacts/${id}/public/data/signups/counter`,
  userRegistrations: (id: string, uid: string) =>
    `artifacts/${id}/users/${uid}/registrations`,
};
