import { NextResponse } from "next/server";
import { dauNgayVN } from "@/lib/ngayVN";
import { requireAdminUser, requireSessionUser } from "@/server/session";
import { getInvoiceDetail } from "@/server/store/history";
import { InvalidDueDateError, InvoiceNotFoundError, setDueDate } from "@/server/store/receivables";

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

/** Đặt hay xoá hạn thanh toán — đổi việc một khoản có được theo dõi công nợ hay không. */
export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { response } = await requireAdminUser();
  if (response) return response;

  const { id } = await params;
  if (!UUID.test(id)) {
    return NextResponse.json({ message: "Không tìm thấy hoá đơn." }, { status: 404 });
  }
  const { dueDate } = await request.json().catch(() => ({}));
  const han = dueDate === null ? null : typeof dueDate === "string" ? dauNgayVN(dueDate) : undefined;
  if (han === undefined || (dueDate !== null && han === null)) {
    return NextResponse.json({ message: "Hạn thanh toán phải có dạng YYYY-MM-DD." }, { status: 400 });
  }

  try {
    return NextResponse.json({ invoice: await setDueDate(id, han) });
  } catch (error) {
    if (error instanceof InvalidDueDateError) return NextResponse.json({ message: error.message }, { status: 400 });
    if (error instanceof InvoiceNotFoundError) {
      return NextResponse.json({ message: error.message }, { status: 404 });
    }
    return NextResponse.json({ message: "Lỗi hệ thống." }, { status: 500 });
  }
}
