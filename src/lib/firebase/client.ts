"use client";

import { getApp, getApps, initializeApp, type FirebaseApp } from "firebase/app";
import { getAuth, type Auth } from "firebase/auth";

const firebaseConfig = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
  storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
};

let app: FirebaseApp | null = null;
let authInstance: Auth | null = null;

/**
 * Lazy on purpose: Next.js server-renders "use client" components too (for
 * the initial HTML), so a plain top-level `getAuth()` call would run during
 * SSR and throw immediately whenever the env vars aren't set/valid —
 * crashing the whole page before anyone could even see the login form.
 * Only call this from an effect or an event handler (never directly in a
 * component's render body), which is exactly what AuthForm/AdminNav do —
 * that ensures it only ever runs in the browser, after hydration.
 */
export function getFirebaseAuth(): Auth {
  if (authInstance) return authInstance;
  app = getApps().length ? getApp() : initializeApp(firebaseConfig);
  authInstance = getAuth(app);
  return authInstance;
}
