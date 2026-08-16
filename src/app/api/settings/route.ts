import { NextResponse } from "next/server";
import { getSettings } from "@/lib/player/db";
import { getSessionUser, unauthorizedResponse } from "@/lib/firebase/session";

export async function GET() {
  const user = await getSessionUser();
  if (!user) return unauthorizedResponse();

  const settings = await getSettings(user.uid);
  return NextResponse.json({ settings });
}
