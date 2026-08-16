import { redirect } from "next/navigation";
import { getSettings } from "@/lib/player/db";
import { getSessionUser } from "@/lib/firebase/session";
import LogoUploader from "@/components/admin/LogoUploader";

export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  const user = await getSessionUser();
  if (!user) redirect("/login");

  const settings = await getSettings(user.uid);

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-xl font-semibold text-white">Settings</h1>
        <p className="text-sm text-white/40">Your logo, shown on all of your players&apos; embeds.</p>
      </div>
      <LogoUploader settings={settings} />
    </div>
  );
}
