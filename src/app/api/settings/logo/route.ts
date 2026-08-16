import { NextRequest, NextResponse } from "next/server";
import { getSettings, updateSettings } from "@/lib/player/db";
import { deleteImageByUrl, uploadLogo } from "@/lib/player/storage";
import { getSessionUser, unauthorizedResponse } from "@/lib/firebase/session";

export async function POST(req: NextRequest) {
  const user = await getSessionUser();
  if (!user) return unauthorizedResponse();

  const form = await req.formData();
  const file = form.get("image");
  if (!(file instanceof File)) {
    return NextResponse.json({ error: "Missing 'image' file" }, { status: 400 });
  }

  let logo;
  try {
    logo = await uploadLogo(user.uid, file);
  } catch (err) {
    return NextResponse.json({ error: (err as Error).message }, { status: 400 });
  }

  const previous = (await getSettings(user.uid)).logo?.url;
  const settings = await updateSettings(user.uid, { logo });
  if (previous) await deleteImageByUrl(previous);

  return NextResponse.json({ settings });
}

export async function DELETE() {
  const user = await getSessionUser();
  if (!user) return unauthorizedResponse();

  const previous = (await getSettings(user.uid)).logo?.url;
  const settings = await updateSettings(user.uid, { logo: null });
  if (previous) await deleteImageByUrl(previous);
  return NextResponse.json({ settings });
}
