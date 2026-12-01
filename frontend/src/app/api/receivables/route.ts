import { NextResponse } from "next/server";
import { requireSessionUser } from "@/server/session";
import { listReceivables } from "@/server/store/receivables";

export async function GET() {
  const { response } = await requireSessionUser();
  if (response) return response;
  return NextResponse.json(await listReceivables());
}
