import { NextRequest, NextResponse } from "next/server";
import { getSettings, updateSettings } from "@/lib/player/db";
import { deleteImageByUrl, saveGlobalImage } from "@/lib/player/storage";

export async function POST(req: NextRequest) {
  const form = await req.formData();
  const file = form.get("image");
  if (!(file instanceof File)) {
    return NextResponse.json({ error: "Missing 'image' file" }, { status: 400 });
  }

  let logo;
  try {
    logo = await saveGlobalImage(file);
  } catch (err) {
    return NextResponse.json({ error: (err as Error).message }, { status: 400 });
  }

  const previous = (await getSettings()).logo?.url;
  const settings = await updateSettings({ logo });
  if (previous) await deleteImageByUrl(previous);

  return NextResponse.json({ settings });
}

export async function DELETE() {
  const previous = (await getSettings()).logo?.url;
  const settings = await updateSettings({ logo: null });
  if (previous) await deleteImageByUrl(previous);
  return NextResponse.json({ settings });
}
