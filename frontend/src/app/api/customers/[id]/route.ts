import { NextResponse } from "next/server";
import { requireAdminUser, requireSessionUser } from "@/server/session";
import { docMaSoThue } from "@/server/maSoThueDauVao";
import { CustomerOpeningDebtError, deleteCustomer, getCustomerById, updateCustomer } from "@/server/store/customers";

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

  const customer = await updateCustomer(id, patch);
  return NextResponse.json({ customer, warning });
}

export async function DELETE(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { response } = await requireAdminUser();
  if (response) return response;

  const { id } = await params;
  try {
    await deleteCustomer(id);
    return new NextResponse(null, { status: 204 });
  } catch (error) {
    if (error instanceof CustomerOpeningDebtError) {
      return NextResponse.json({ message: error.message }, { status: 409 });
    }
    throw error;
  }
}
