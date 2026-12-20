import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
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

  const { newPassword } = body;
  let passwordHash: string | undefined;
  if (newPassword !== undefined) {
    if (target.id === admin.id) {
      return NextResponse.json({ message: "Hãy đổi mật khẩu của bạn trong trang cá nhân." }, { status: 400 });
    }
    if (target.role !== "staff") {
      return NextResponse.json({ message: "Chỉ được đặt lại mật khẩu cho nhân viên." }, { status: 403 });
    }
    if (typeof newPassword !== "string" || newPassword.length < 6) {
      return NextResponse.json({ message: "Mật khẩu phải có ít nhất 6 ký tự." }, { status: 400 });
    }
    if (bcrypt.truncates(newPassword)) {
      return NextResponse.json({ message: "Mật khẩu tối đa 72 byte UTF-8." }, { status: 400 });
    }
    passwordHash = await bcrypt.hash(newPassword, 10);
  }

  try {
    const user = await updateUser(id, { role: body.role, passwordHash });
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
