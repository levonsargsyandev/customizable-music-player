import { NextRequest, NextResponse } from "next/server";
import { getAdminAuth } from "@/lib/firebase/admin";
import { SESSION_COOKIE_NAME, SESSION_MAX_AGE_MS } from "@/lib/firebase/session";
import { ensureUserProfile, isEmailAllowed } from "@/lib/player/db";

// The single authoritative choke point for invite-only access: every
// successful client-side Firebase sign-in (any provider, signup or signin)
// must come through here to get a working session. If the email isn't on
// the allowlist, no cookie is set — the Firebase Auth account may already
// exist (Google sign-in creates one on first use) but that alone never
// grants access to this app.
export async function POST(req: NextRequest) {
  const adminAuth = getAdminAuth();
  const body = await req.json().catch(() => null);
  const idToken = body?.idToken;
  if (typeof idToken !== "string" || !idToken) {
    return NextResponse.json({ error: "Missing idToken" }, { status: 400 });
  }

  let decoded;
  try {
    decoded = await adminAuth.verifyIdToken(idToken);
  } catch {
    return NextResponse.json({ error: "Invalid or expired token" }, { status: 401 });
  }

  const email = decoded.email;
  if (!email || !(await isEmailAllowed(email))) {
    return NextResponse.json(
      { error: "This email isn't approved for an account yet. Contact an admin to get access." },
      { status: 403 },
    );
  }

  const userRecord = await adminAuth.getUser(decoded.uid);
  await ensureUserProfile(decoded.uid, {
    email: userRecord.email ?? null,
    displayName: userRecord.displayName ?? null,
    photoURL: userRecord.photoURL ?? null,
  });

  const sessionCookie = await adminAuth.createSessionCookie(idToken, { expiresIn: SESSION_MAX_AGE_MS });
  const response = NextResponse.json({ ok: true });
  response.cookies.set(SESSION_COOKIE_NAME, sessionCookie, {
    httpOnly: true,
    secure: true,
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_MAX_AGE_MS / 1000,
  });
  return response;
}

export async function DELETE() {
  const response = NextResponse.json({ ok: true });
  response.cookies.set(SESSION_COOKIE_NAME, "", { httpOnly: true, secure: true, sameSite: "lax", path: "/", maxAge: 0 });
  return response;
}
