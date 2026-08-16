import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/firebase/session";

export default async function HomePage() {
  const user = await getSessionUser();
  redirect(user ? "/players" : "/login");
}
