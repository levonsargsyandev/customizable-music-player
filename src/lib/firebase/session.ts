import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { getAdminAuth } from "./admin";

export const SESSION_COOKIE_NAME = "idp_session";
export const SESSION_MAX_AGE_MS = 14 * 24 * 60 * 60 * 1000; // Admin SDK's session-cookie ceiling.

export interface SessionUser {
  uid: string;
  email: string | null;
}

/**
 * Verifies the session cookie and returns the user, or null if
 * missing/invalid/expired. Used both by Route Handlers (which respond 401
 * themselves on null) and by Server Components/layouts (which redirect to
 * /login on null, since a Server Component can't return a 401 response).
 *
 * Wrapped in React's cache() so the admin layout's guard check and a
 * nested page's own call within the same request share one verification
 * instead of decoding the cookie twice.
 */
export const getSessionUser = cache(async (): Promise<SessionUser | null> => {
  const cookieStore = await cookies();
  const sessionCookie = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (!sessionCookie) return null;

  try {
    const decoded = await getAdminAuth().verifySessionCookie(sessionCookie, true);
    return { uid: decoded.uid, email: decoded.email ?? null };
  } catch {
    return null;
  }
});

export function unauthorizedResponse() {
  return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
}
