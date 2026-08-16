#!/usr/bin/env node
// Adds an email to the invite-only allowlist via the Admin SDK — a faster
// alternative to adding it by hand in the Firebase Console's Firestore UI.
// Usage: npm run allow-email -- someone@example.com
import { cert, initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";

const email = process.argv[2];
if (!email) {
  console.error("Usage: npm run allow-email -- someone@example.com");
  process.exit(1);
}

const projectId = process.env.FIREBASE_ADMIN_PROJECT_ID;
const clientEmail = process.env.FIREBASE_ADMIN_CLIENT_EMAIL;
const privateKey = process.env.FIREBASE_ADMIN_PRIVATE_KEY?.replace(/\\n/g, "\n");

if (!projectId || !clientEmail || !privateKey) {
  console.error("Missing FIREBASE_ADMIN_* env vars in .env — see .env.example.");
  process.exit(1);
}

const app = initializeApp({ credential: cert({ projectId, clientEmail, privateKey }) });
const db = getFirestore(app);

const normalized = email.trim().toLowerCase();
await db.collection("allowed_emails").doc(normalized).set({ addedAt: new Date() });
console.log(`Added ${normalized} to the allowlist.`);
