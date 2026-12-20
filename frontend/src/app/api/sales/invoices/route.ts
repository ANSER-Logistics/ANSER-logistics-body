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
  listInvoices,
  NoItemError,
  ProductNotFoundError,
  SalePriceChangedError,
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

  const { customerId, customerName, note, items, dueDate } = await request.json().catch(() => ({}));

  if ((!customerId && !customerName) || !Array.isArray(items) || items.length === 0) {
    return NextResponse.json({ message: "Thiếu tên khách hàng hoặc danh sách sản phẩm." }, { status: 400 });
  }

  for (const item of items) {
    if (!item?.productId || !Number.isFinite(Number(item.quantity)) || Number(item.quantity) <= 0) {
      return NextResponse.json({ message: "Danh sách sản phẩm không hợp lệ." }, { status: 400 });
    }
    if (item.expectedUnitPrice === undefined) {
      return NextResponse.json(
        { message: "Trang bán hàng đã cũ. Vui lòng tải lại trang để kiểm tra giá." },
        { status: 400 },
      );
    }
    if (!Number.isSafeInteger(item.expectedUnitPrice) || item.expectedUnitPrice <= 0) {
      return NextResponse.json({ message: "Đơn giá bán phải là số nguyên lớn hơn 0₫." }, { status: 400 });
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
    resolvedCustomerName = customer.name;
  }

  try {
    const invoice = await createInvoice({
      customerId: customerId || undefined,
      customerName: resolvedCustomerName,
      // Người lập lấy từ phiên đăng nhập, không nhận từ trình duyệt (giống phiếu kho).
      employeeId: user.employeeId ?? undefined,
      note: note || undefined,
      dueDate: han,
      items: items.map((item: { productId: string; quantity: number; expectedUnitPrice: number }) => ({
        productId: item.productId,
        quantity: Number(item.quantity),
        expectedUnitPrice: item.expectedUnitPrice,
      })),
    });
    return NextResponse.json({ invoice }, { status: 201 });
  } catch (error) {
    if (error instanceof ProductNotFoundError) {
      return NextResponse.json({ message: error.message }, { status: 404 });
    }
    if (error instanceof NoItemError) {
      return NextResponse.json({ message: error.message }, { status: 400 });
    }
    if (
      error instanceof InsufficientStockError ||
      error instanceof CrossWarehouseError ||
      error instanceof SalePriceChangedError
    ) {
      return NextResponse.json({ message: error.message }, { status: 409 });
    }
    return NextResponse.json({ message: "Lỗi hệ thống" }, { status: 500 });
  }
}
