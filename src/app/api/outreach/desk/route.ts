import { NextResponse } from "next/server";
import { requireUser, unauthorized } from "@/lib/tenant";
import { getDeskForUser } from "@/lib/outreach/desk";

export async function GET() {
  const user = await requireUser();
  if (!user) return unauthorized();
  const desk = await getDeskForUser(user.id);
  return NextResponse.json(desk);
}
