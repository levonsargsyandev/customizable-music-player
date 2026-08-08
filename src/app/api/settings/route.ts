import { NextResponse } from "next/server";
import { getSettings } from "@/lib/player/db";

export async function GET() {
  const settings = await getSettings();
  return NextResponse.json({ settings });
}
