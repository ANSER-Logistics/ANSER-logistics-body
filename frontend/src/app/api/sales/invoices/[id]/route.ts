import { NextResponse } from "next/server";
import { requireSessionUser } from "@/server/session";
import { getInvoiceDetail } from "@/server/store/history";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { response } = await requireSessionUser();
  if (response) return response;

  const { id } = await params;
  const hoaDon = UUID.test(id) ? await getInvoiceDetail(id) : undefined;
  if (!hoaDon) {
    return NextResponse.json({ message: "Không tìm thấy hoá đơn." }, { status: 404 });
  }
  return NextResponse.json(hoaDon);
}
