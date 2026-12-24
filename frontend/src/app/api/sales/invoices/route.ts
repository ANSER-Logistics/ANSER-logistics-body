import { AlreadyRecorded, writeId } from "@/server/store/writeId";
import { isDeadlock } from "@/server/productLocks";
import { validSalesQuantity } from "@/lib/salesQuantity";
import { NextResponse } from "next/server";
import { dauNgayVN, ngayCuaVN } from "@/lib/ngayVN";
import { requireSessionUser } from "@/server/session";
import { getCustomerById } from "@/server/store/customers";
import { searchInvoices } from "@/server/store/history";
import { InsufficientStockError } from "@/server/store/inventory";
import { docThamSoTraCuu } from "@/server/thamSoTraCuu";
import {
  createInvoice,
  CrossWarehouseError,
  InvoiceAmountError,
  listInvoices,
  NoItemError,
  ProductNotFoundError,
} from "@/server/store/sales";

export async function GET(request: Request) {
  const { response } = await requireSessionUser();
  if (response) return response;

  const { searchParams } = new URL(request.url);
  // Có `page` là trang lịch sử: lọc ngày, tìm chữ, chia trang. Không có thì giữ cách trả cũ.
  if (searchParams.has("page")) {
    const doc = docThamSoTraCuu(searchParams);
    if (doc.loi !== undefined) return NextResponse.json({ message: doc.loi }, { status: 400 });
    return NextResponse.json(await searchInvoices(doc.loc));
  }
  const limitParam = searchParams.get("limit");
  const invoices = await listInvoices({ limit: limitParam ? Number(limitParam) : undefined });
  return NextResponse.json({ invoices });
}

export async function POST(request: Request) {
  const { user, response } = await requireSessionUser();
  if (response) return response;

  const { customerId, customerName: rawName, note, items, dueDate } = (await request.json().catch(() => null)) ?? {};
  const customerName = typeof rawName === "string" ? rawName.trim() : "";

  if ((!customerId && !customerName) || !Array.isArray(items) || items.length === 0) {
    return NextResponse.json({ message: "Thiếu tên khách hàng hoặc danh sách sản phẩm." }, { status: 400 });
  }

  for (const item of items) {
    if (!item?.productId || !validSalesQuantity(item.quantity)) {
      return NextResponse.json(
        { message: "Mỗi dòng cần sản phẩm và số lượng dương có tối đa 3 chữ số thập phân." },
        { status: 400 },
      );
    }
  }

  let han: Date | undefined;
  if (dueDate) {
    const ngay = typeof dueDate === "string" ? dauNgayVN(dueDate) : null;
    if (!ngay || dueDate < ngayCuaVN(new Date())) {
      return NextResponse.json(
        { message: "Hạn thanh toán phải là ngày từ hôm nay trở đi (YYYY-MM-DD)." },
        { status: 400 },
      );
    }
    han = ngay;
  }

  let resolvedCustomerName = customerName;
  if (customerId) {
    const customer = await getCustomerById(customerId);
    if (!customer) {
      return NextResponse.json({ message: "Không tìm thấy khách hàng." }, { status: 400 });
    }
    resolvedCustomerName = customer.name.trim();
    if (!resolvedCustomerName)
      return NextResponse.json({ message: "Bổ sung tên khách hàng trước khi lập hoá đơn." }, { status: 400 });
  }

  const operation = writeId(request.headers.get("Idempotency-Key"), user.id, "sale");
  if (operation === null) {
    return NextResponse.json({ message: "Mã thao tác không hợp lệ." }, { status: 400 });
  }

  try {
    const invoice = await createInvoice({
      writeId: operation,
      customerId: customerId || undefined,
      customerName: resolvedCustomerName,
      // Người lập lấy từ phiên đăng nhập, không nhận từ trình duyệt (giống phiếu kho).
      employeeId: user.employeeId ?? undefined,
      note: note || undefined,
      dueDate: han,
      items: items.map((item: { productId: string; quantity: number }) => ({
        productId: item.productId,
        quantity: Number(item.quantity),
      })),
    });
    return NextResponse.json({ invoice }, { status: 201 });
  } catch (error) {
    if (error instanceof AlreadyRecorded) {
      return NextResponse.json(
        { message: error.message, recordId: error.recordId },
        { status: 409, headers: { "Idempotency-Replayed": "true" } },
      );
    }
    if (isDeadlock(error))
      return NextResponse.json(
        { message: "Giao dịch bị huỷ do xung đột. Kiểm tra lại tồn kho rồi thử lại." },
        { status: 409 },
      );
    if (error instanceof ProductNotFoundError) {
      return NextResponse.json({ message: error.message }, { status: 404 });
    }
    if (error instanceof NoItemError || error instanceof InvoiceAmountError) {
      return NextResponse.json({ message: error.message }, { status: 400 });
    }
    if (error instanceof InsufficientStockError || error instanceof CrossWarehouseError) {
      return NextResponse.json({ message: error.message }, { status: 409 });
    }
    return NextResponse.json({ message: "Lỗi hệ thống" }, { status: 500 });
  }
}
