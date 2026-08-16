import type { ReactNode } from "react";
import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/firebase/session";

export default async function AuthLayout({ children }: { children: ReactNode }) {
  // Mirror image of the admin guard: an already-signed-in visitor hitting
  // /login or /signup gets sent straight to the app instead.
  const user = await getSessionUser();
  if (user) redirect("/players");

  return (
    <div className="flex min-h-screen items-center justify-center bg-neutral-950 p-4">
      <div className="w-full max-w-sm">
        <p className="mb-6 text-center text-sm font-semibold tracking-tight text-white">IndyPlayer</p>
        {children}
      </div>
    </div>
  );
}
