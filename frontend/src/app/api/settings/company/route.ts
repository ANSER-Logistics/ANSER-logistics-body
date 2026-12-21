import { NextResponse } from "next/server";
import { requireAdminUser, requireSessionUser } from "@/server/session";
import { getCompanySettings, updateCompanySettings, companyGuard } from "@/server/store/settings";

export async function GET() {
  const { response } = await requireSessionUser();
  if (response) return response;

  const settings = await getCompanySettings();
  return NextResponse.json({ settings });
}

export async function PATCH(request: Request) {
  const { response } = await requireAdminUser();
  if (response) return response;

  const body = await request.json().catch(() => ({}));

  if (!body || typeof body !== "object" || Array.isArray(body))
    return NextResponse.json({ message: "Dữ liệu không hợp lệ." }, { status: 400 });
  if (body.name !== undefined && (typeof body.name !== "string" || !body.name.trim())) {
    return NextResponse.json({ message: "Tên doanh nghiệp không được để trống." }, { status: 400 });
  }

  if (body.currency !== undefined && body.currency !== "VND") {
    return NextResponse.json({ message: "Hệ thống hiện chỉ hỗ trợ VND." }, { status: 400 });
  }

  const patch = {
    name: body.name !== undefined ? body.name : undefined,
    address: body.address !== undefined ? body.address || null : undefined,
    phone: body.phone !== undefined ? body.phone || null : undefined,
    email: body.email !== undefined ? body.email || null : undefined,
    taxCode: body.taxCode !== undefined ? body.taxCode || null : undefined,
    currency: body.currency,
  };
  const guard = companyGuard(patch, body.expected);
  if (guard === null)
    return NextResponse.json({ message: "Thiếu hoặc sai giá trị ban đầu của trường đã sửa." }, { status: 400 });
  const settings = await updateCompanySettings(patch, guard);
  if (!settings)
    return NextResponse.json(
      { message: "Dữ liệu đã thay đổi. Hãy tải lại và đối chiếu trước khi lưu." },
      { status: 409 },
    );
  return NextResponse.json({ settings });
}
