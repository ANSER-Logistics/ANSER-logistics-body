import { NextResponse } from "next/server";
import { requireAdminUser, requireSessionUser } from "@/server/session";
import { docMaSoThue } from "@/server/maSoThueDauVao";
import { deleteCustomer, getCustomerById, updateCustomer } from "@/server/store/customers";

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { response } = await requireSessionUser();
  if (response) return response;

  const { id } = await params;
  const customer = await getCustomerById(id);
  if (!customer) {
    return NextResponse.json({ message: "Không tìm thấy khách hàng." }, { status: 404 });
  }
  return NextResponse.json({ customer });
}

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { response } = await requireAdminUser();
  if (response) return response;

  const { id } = await params;
  const body = await request.json().catch(() => ({}));

  const existing = await getCustomerById(id);
  if (!existing) {
    return NextResponse.json({ message: "Không tìm thấy khách hàng." }, { status: 404 });
  }

  const patch: Partial<{
    name: string;
    phone: string | null;
    email: string | null;
    address: string | null;
    note: string | null;
    taxCode: string | null;
  }> = {};
  if (body.name !== undefined) patch.name = body.name;
  if (body.phone !== undefined) patch.phone = body.phone || null;
  if (body.email !== undefined) patch.email = body.email || null;
  if (body.address !== undefined) patch.address = body.address || null;
  if (body.note !== undefined) patch.note = body.note || null;

  // Chỉ kiểm khi mã số thuế ĐỔI: bản ghi cũ nhập từ Excel mà sai mã không được chặn việc sửa số điện thoại.
  let warning: string | undefined;
  if (body.taxCode !== undefined && (body.taxCode || null) !== existing.taxCode) {
    const mst = await docMaSoThue(body.taxCode, id);
    if (mst.loi) return NextResponse.json({ message: mst.loi }, { status: 400 });
    patch.taxCode = mst.luu;
    warning = mst.canhBao;
  }

  const expected: Partial<typeof patch> = {};
  if (Object.keys(patch).length > 0 || body.expected !== undefined) {
    if (!body.expected || typeof body.expected !== "object" || Array.isArray(body.expected)) {
      return NextResponse.json({ message: "Dữ liệu đối chiếu không hợp lệ." }, { status: 400 });
    }
    for (const key of Object.keys(patch) as (keyof typeof patch)[]) {
      const value = body.expected[key];
      if (typeof value !== "string" && !(value === null && key !== "name")) {
        return NextResponse.json({ message: "Thiếu giá trị ban đầu của trường đã sửa." }, { status: 400 });
      }
      expected[key] = value;
    }
  }
  const customer = await updateCustomer(id, patch, expected);
  if (!customer)
    return NextResponse.json({ message: "Thông tin khách đã thay đổi. Hãy tải lại trước khi sửa." }, { status: 409 });
  return NextResponse.json({ customer, warning });
}

export async function DELETE(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { response } = await requireAdminUser();
  if (response) return response;

  const { id } = await params;
  await deleteCustomer(id);
  return new NextResponse(null, { status: 204 });
}
