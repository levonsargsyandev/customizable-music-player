import { getSettings } from "@/lib/player/db";
import LogoUploader from "@/components/admin/LogoUploader";

export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  const settings = await getSettings();

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-xl font-semibold text-white">Settings</h1>
        <p className="text-sm text-white/40">Global settings shared by every player.</p>
      </div>
      <LogoUploader settings={settings} />
    </div>
  );
}
