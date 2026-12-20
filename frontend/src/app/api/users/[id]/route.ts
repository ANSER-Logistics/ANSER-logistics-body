import { NextResponse } from "next/server";
import { requireAdmin } from "@/server/session";
import {
  ASSIGNABLE_ROLES,
  LastAdminError,
  deleteUser,
  findUserById,
  toPublicUser,
  updateUser,
} from "@/server/store/users";

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const admin = await requireAdmin();
  if (!admin) {
    return NextResponse.json({ message: "Không có quyền truy cập." }, { status: 403 });
  }

  const { id } = await params;
  const body = await request.json().catch(() => ({}));

  if (body.role !== undefined && !ASSIGNABLE_ROLES.includes(body.role)) {
    return NextResponse.json({ message: "Vai trò không hợp lệ." }, { status: 400 });
  }

  const target = await findUserById(id);
  if (!target) {
    return NextResponse.json({ message: "Không tìm thấy tài khoản." }, { status: 404 });
  }

  try {
    const user = await updateUser(id, { role: body.role });
    if (!user) return NextResponse.json({ message: "Không tìm thấy tài khoản." }, { status: 404 });
    return NextResponse.json({ user: toPublicUser(user) });
  } catch (error) {
    if (error instanceof LastAdminError) return NextResponse.json({ message: error.message }, { status: 400 });
    throw error;
  }
}

export async function DELETE(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const admin = await requireAdmin();
  if (!admin) {
    return NextResponse.json({ message: "Không có quyền truy cập." }, { status: 403 });
  }

  const { id } = await params;
  if (id === admin.id) {
    return NextResponse.json({ message: "Không thể xoá tài khoản của chính bạn." }, { status: 400 });
  }

  const target = await findUserById(id);
  if (!target) {
    return NextResponse.json({ message: "Không tìm thấy tài khoản." }, { status: 404 });
  }
  try {
    await deleteUser(id);
    return new NextResponse(null, { status: 204 });
  } catch (error) {
    if (error instanceof LastAdminError) return NextResponse.json({ message: error.message }, { status: 400 });
    throw error;
  }
}
