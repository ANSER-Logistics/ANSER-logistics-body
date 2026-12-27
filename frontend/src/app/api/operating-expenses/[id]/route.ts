import { NextResponse } from "next/server";
import { requireAdminUser } from "@/server/session";
import { deleteExpense } from "@/server/store/operatingExpenses";

export async function DELETE(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { response } = await requireAdminUser();
  if (response) return response;

  const { id } = await params;
  await deleteExpense(id);
  return new NextResponse(null, { status: 204 });
}
