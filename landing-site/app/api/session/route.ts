import { NextResponse } from "next/server";
import { getServerSession } from "@/lib/session";

export const dynamic = "force-dynamic";

/** Name and email of the signed-in visitor, for the navbar. No cookie: no database call. */
export async function GET() {
  const session = await getServerSession();
  const user = session?.user ? { name: session.user.name, email: session.user.email } : null;
  return NextResponse.json({ user }, { headers: { "Cache-Control": "private, no-store" } });
}
