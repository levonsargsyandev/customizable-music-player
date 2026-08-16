"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createUserWithEmailAndPassword, GoogleAuthProvider, signInWithEmailAndPassword, signInWithPopup } from "firebase/auth";
import { getFirebaseAuth } from "@/lib/firebase/client";
import { checkPassword, isValidEmail } from "@/lib/auth/validation";
import { authErrorMessage } from "@/lib/auth/errors";
import GoogleIcon from "./GoogleIcon";

const ALLOWLIST_REJECTED_MESSAGE = "This email isn't approved for an account yet. Contact an admin to get access.";
const GOOGLE_ACCOUNT_EXISTS_MESSAGE = "This email already has an account via Google — use \"Continue with Google\" above instead.";

async function postJson(url: string, body: unknown) {
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  return { ok: res.ok, body: await res.json().catch(() => null) };
}

export default function AuthForm({ mode }: { mode: "signin" | "signup" }) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const passwordCheck = checkPassword(password);
  const passwordsMatch = password === confirmPassword;

  async function establishSession(idToken: string) {
    const { ok, body } = await postJson("/api/auth/session", { idToken });
    if (!ok) {
      // The allowlist rejected this sign-in. A Firebase Auth account may
      // have just been created (Google always creates one on first use;
      // email/password signup does too) — we don't delete it server-side
      // (see plan notes), but sign out locally so the client doesn't sit in
      // a half-authenticated state with no working session.
      await getFirebaseAuth().signOut();
      throw new Error(body?.error || ALLOWLIST_REJECTED_MESSAGE);
    }
    router.push("/players");
    router.refresh();
  }

  async function handleEmailSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);

    if (!isValidEmail(email)) {
      setError("Please enter a valid email address.");
      return;
    }
    if (mode === "signup") {
      if (!passwordCheck.valid) {
        setError("Please choose a stronger password — see the requirements below.");
        return;
      }
      if (!passwordsMatch) {
        setError("Passwords don't match.");
        return;
      }
    }

    setLoading(true);
    try {
      const auth = getFirebaseAuth();
      if (mode === "signup") {
        const { body: precheck } = await postJson("/api/auth/check-allowlist", { email: email.trim() });
        if (!precheck?.allowed) {
          setError(ALLOWLIST_REJECTED_MESSAGE);
          return;
        }
        if (precheck.hasGoogleAccount) {
          setError(GOOGLE_ACCOUNT_EXISTS_MESSAGE);
          return;
        }
        const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
        await establishSession(await cred.user.getIdToken());
      } else {
        const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
        await establishSession(await cred.user.getIdToken());
      }
    } catch (err) {
      setError(err instanceof Error && err.message === ALLOWLIST_REJECTED_MESSAGE ? err.message : authErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }

  async function handleGoogle() {
    setError(null);
    setLoading(true);
    try {
      const result = await signInWithPopup(getFirebaseAuth(), new GoogleAuthProvider());
      await establishSession(await result.user.getIdToken());
    } catch (err) {
      setError(err instanceof Error && err.message === ALLOWLIST_REJECTED_MESSAGE ? err.message : authErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex flex-col gap-5 rounded-2xl border border-white/10 bg-neutral-900 p-6">
      <div>
        <h1 className="text-lg font-semibold text-white">{mode === "signin" ? "Sign in" : "Create your account"}</h1>
        <p className="mt-1 text-sm text-white/40">
          {mode === "signin" ? "Welcome back to IndyPlayer." : "Invite-only — your email must already be approved."}
        </p>
      </div>

      {error && (
        <p className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-300">{error}</p>
      )}

      <button
        type="button"
        onClick={handleGoogle}
        disabled={loading}
        className="flex items-center justify-center gap-2 rounded-full border border-white/15 bg-white/5 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-white/10 disabled:pointer-events-none disabled:opacity-50"
      >
        <GoogleIcon className="h-4 w-4" />
        Continue with Google
      </button>

      <div className="flex items-center gap-3 text-xs text-white/30">
        <div className="h-px flex-1 bg-white/10" />
        or
        <div className="h-px flex-1 bg-white/10" />
      </div>

      <form onSubmit={handleEmailSubmit} className="flex flex-col gap-3">
        <div className="flex flex-col gap-1.5">
          <label className="text-xs font-medium text-white/50" htmlFor="email">
            Email
          </label>
          <input
            id="email"
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-sm text-white placeholder:text-white/30 focus:border-white/30 focus:outline-none"
            placeholder="you@example.com"
            autoComplete="email"
          />
        </div>

        <div className="flex flex-col gap-1.5">
          <label className="text-xs font-medium text-white/50" htmlFor="password">
            Password
          </label>
          <input
            id="password"
            type="password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-sm text-white placeholder:text-white/30 focus:border-white/30 focus:outline-none"
            placeholder="••••••••"
            autoComplete={mode === "signin" ? "current-password" : "new-password"}
          />
        </div>

        {mode === "signup" && (
          <>
            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-medium text-white/50" htmlFor="confirmPassword">
                Confirm password
              </label>
              <input
                id="confirmPassword"
                type="password"
                required
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                className={`rounded-lg border bg-white/5 px-3 py-2 text-sm text-white placeholder:text-white/30 focus:outline-none ${
                  confirmPassword && !passwordsMatch ? "border-red-500/50" : "border-white/10 focus:border-white/30"
                }`}
                placeholder="••••••••"
                autoComplete="new-password"
              />
              {confirmPassword && !passwordsMatch && <p className="text-xs text-red-300">Passwords don&apos;t match.</p>}
            </div>

            {password && (
              <ul className="flex flex-col gap-1 rounded-lg border border-white/10 bg-white/[0.03] p-3 text-xs">
                <PasswordRule ok={passwordCheck.minLength} label="At least 8 characters" />
                <PasswordRule
                  ok={passwordCheck.complexityCount >= 2}
                  label="At least 2 of: uppercase, lowercase, number, symbol"
                />
              </ul>
            )}
          </>
        )}

        <button
          type="submit"
          disabled={loading}
          className="mt-2 rounded-full bg-white px-4 py-2.5 text-sm font-semibold text-black transition-transform hover:scale-[1.02] disabled:pointer-events-none disabled:opacity-50"
        >
          {mode === "signin" ? "Sign in" : "Sign up"}
        </button>
      </form>

      <p className="text-center text-sm text-white/40">
        {mode === "signin" ? (
          <>
            Don&apos;t have an account?{" "}
            <Link className="text-white underline" href="/signup">
              Sign up
            </Link>
          </>
        ) : (
          <>
            Already have an account?{" "}
            <Link className="text-white underline" href="/login">
              Sign in
            </Link>
          </>
        )}
      </p>
    </div>
  );
}

function PasswordRule({ ok, label }: { ok: boolean; label: string }) {
  return (
    <li className={`flex items-center gap-1.5 ${ok ? "text-emerald-400" : "text-white/40"}`}>
      <span aria-hidden>{ok ? "✓" : "○"}</span>
      {label}
    </li>
  );
}
