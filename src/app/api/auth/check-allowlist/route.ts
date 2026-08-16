import { NextRequest, NextResponse } from "next/server";
import { getAdminAuth } from "@/lib/firebase/admin";
import { isEmailAllowed, normalizeEmail } from "@/lib/player/db";

// Public, unauthenticated — a fast, friendly pre-check for the signup form
// only. It's a UX nicety, not the security boundary: the account isn't
// created yet at this point, and /api/auth/session enforces the same
// allowlist authoritatively regardless of how this is bypassed (e.g. Google
// sign-in, which has no equivalent pre-check step).
export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => null);
  const email = body?.email;
  if (typeof email !== "string" || !email) {
    return NextResponse.json({ error: "Missing email" }, { status: 400 });
  }

  const allowed = await isEmailAllowed(email);
  if (!allowed) return NextResponse.json({ allowed: false });

  // An allowed email can already have a Google-only Firebase Auth account —
  // e.g. someone tried "Continue with Google" before being approved. That
  // popup completes and creates a real account even though /api/auth/session
  // then rejects it (deliberately never auto-deleted, to avoid ever
  // destroying a real account over a bug). Flag that here so the signup form
  // can point them at Google instead of a confusing EMAIL_EXISTS error.
  let hasGoogleAccount = false;
  try {
    const existing = await getAdminAuth().getUserByEmail(normalizeEmail(email));
    const providers = existing.providerData.map((p) => p.providerId);
    hasGoogleAccount = providers.includes("google.com") && !providers.includes("password");
  } catch {
    // No existing account for this email — the common case.
  }

  return NextResponse.json({ allowed: true, hasGoogleAccount });
}
