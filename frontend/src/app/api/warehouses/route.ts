import { normalizeIdentifier } from "@/lib/normalizeIdentifier";
import { NextResponse } from "next/server";
import { requireAdminUser, requireSessionUser } from "@/server/session";
import { createWarehouse, listWarehouses, WarehouseNameTakenError } from "@/server/store/warehouses";

export async function GET() {
  const { response } = await requireSessionUser();
  if (response) return response;

  const warehouses = await listWarehouses();
  return NextResponse.json({ warehouses });
}

export async function POST(request: Request) {
  const { response } = await requireAdminUser();
  if (response) return response;

  const body = await request.json().catch(() => null);
  const name = typeof body?.name === "string" ? normalizeIdentifier(body.name) : "";

  if (!name) {
    return NextResponse.json({ message: "Thiếu tên kho." }, { status: 400 });
  }

  try {
    const warehouse = await createWarehouse(name);
    return NextResponse.json({ warehouse }, { status: 201 });
  } catch (error) {
    if (!(error instanceof WarehouseNameTakenError))
      return NextResponse.json({ message: "Không tạo được kho." }, { status: 500 });
    return NextResponse.json({ message: "Tên kho đã tồn tại." }, { status: 409 });
  }
}
