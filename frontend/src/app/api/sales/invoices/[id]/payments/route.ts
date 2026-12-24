import { AlreadyRecorded, writeId } from "@/server/store/writeId";
import { NextResponse } from "next/server";
import { dauNgayVN, ngayCuaVN } from "@/lib/ngayVN";
import { requireSessionUser } from "@/server/session";
import { addPayment, InvalidPaymentError, InvoiceNotFoundError } from "@/server/store/receivables";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CACH_THU = ["cash", "bank_transfer", "other"] as const;

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { user, response } = await requireSessionUser();
  if (response) return response;

  const { id } = await params;
  if (!UUID.test(id)) {
    return NextResponse.json({ message: "Không tìm thấy hoá đơn." }, { status: 404 });
  }

  const body = await request.json().catch(() => ({}));
  const method = CACH_THU.find((c) => c === body.method);
  if (!method) {
    return NextResponse.json({ message: "Chọn cách thu tiền." }, { status: 400 });
  }
  if (typeof body.amount !== "number") {
    return NextResponse.json({ message: "Số tiền không hợp lệ." }, { status: 400 });
  }

  // Ngày thu để trống = bây giờ. Chọn hôm nay cũng ghi giờ hiện tại, không ghi 00:00.
  let paidAt: Date | undefined;
  if (body.paidDate) {
    const homNay = ngayCuaVN(new Date());
    const ngay = typeof body.paidDate === "string" ? dauNgayVN(body.paidDate) : null;
    if (!ngay || body.paidDate > homNay) {
      return NextResponse.json({ message: "Ngày thu không hợp lệ hoặc ở tương lai." }, { status: 400 });
    }
    paidAt = body.paidDate === homNay ? undefined : ngay;
  }

  const operation = writeId(request.headers.get("Idempotency-Key"), user.id, "payment:" + id.toLowerCase());
  if (operation === null) {
    return NextResponse.json({ message: "Mã thao tác không hợp lệ." }, { status: 400 });
  }

  try {
    const kq = await addPayment({
      writeId: operation,
      invoiceId: id,
      amount: body.amount,
      method,
      paidAt,
      note: typeof body.note === "string" ? body.note : undefined,
      laAdmin: user.role === "admin",
    });
    return NextResponse.json(kq, { status: 201 });
  } catch (error) {
    if (error instanceof AlreadyRecorded) {
      return NextResponse.json(
        { message: error.message, recordId: error.recordId },
        { status: 409, headers: { "Idempotency-Replayed": "true" } },
      );
    }
    if (error instanceof InvoiceNotFoundError) {
      return NextResponse.json({ message: error.message }, { status: 404 });
    }
    if (error instanceof InvalidPaymentError) {
      return NextResponse.json({ message: error.message }, { status: 400 });
    }
    return NextResponse.json({ message: "Lỗi hệ thống." }, { status: 500 });
  }
}
