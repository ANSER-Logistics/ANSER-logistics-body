import { cookies } from "next/headers";
import { authCookieOptions, COOKIE_NAME, signToken } from "@/server/auth";
import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { updateUser, toPublicUser } from "@/server/store/users";
import { getSessionUser } from "@/server/session";

export async function GET() {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ message: "Chưa đăng nhập." }, { status: 401 });
  }
  return NextResponse.json({ user: toPublicUser(user) });
}

export async function PATCH(request: Request) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ message: "Chưa đăng nhập." }, { status: 401 });
  }

  const body = (await request.json().catch(() => null)) ?? {};

  let passwordHash: string | undefined;
  if (body.currentPassword !== undefined || body.newPassword !== undefined) {
    if (
      typeof body.currentPassword !== "string" ||
      typeof body.newPassword !== "string" ||
      !body.currentPassword ||
      !body.newPassword
    ) {
      return NextResponse.json({ message: "Thiếu mật khẩu hiện tại hoặc mật khẩu mới." }, { status: 400 });
    }
    if (body.newPassword.length < 6) {
      return NextResponse.json({ message: "Mật khẩu mới phải có ít nhất 6 ký tự." }, { status: 400 });
    }
    if (bcrypt.truncates(body.newPassword)) {
      return NextResponse.json({ message: "Mật khẩu tối đa 72 byte UTF-8." }, { status: 400 });
    }
    if (!(await bcrypt.compare(body.currentPassword, user.passwordHash))) {
      return NextResponse.json({ message: "Mật khẩu hiện tại không đúng." }, { status: 400 });
    }
    passwordHash = await bcrypt.hash(body.newPassword, 10);
  }

  const profilePatch: Partial<{ firstName: string; lastName: string; phone: string | null; passwordHash: string }> = {};
  const expected: Partial<{ firstName: string; lastName: string; phone: string | null }> = {};
  for (const key of ["firstName", "lastName", "phone"] as const) {
    const value = body[key];
    if (value === undefined) continue;
    const old = body.expected?.[key];
    if (typeof old !== "string" && !(key === "phone" && old === null)) {
      return NextResponse.json({ message: "Thiếu giá trị gốc. Vui lòng tải lại trang." }, { status: 400 });
    }
    if (key === "phone") {
      if (value !== null && typeof value !== "string")
        return NextResponse.json({ message: "Số điện thoại không hợp lệ." }, { status: 400 });
      expected.phone = old;
      profilePatch.phone = value || null;
    } else {
      if (typeof value !== "string" || !value.trim())
        return NextResponse.json(
          { message: key === "firstName" ? "Tên không được để trống." : "Họ không được để trống." },
          { status: 400 },
        );
      expected[key] = old;
      profilePatch[key] = value;
    }
  }

  if (passwordHash !== undefined) profilePatch.passwordHash = passwordHash;
  const updated =
    Object.keys(profilePatch).length > 0
      ? await updateUser(user.id, profilePatch, passwordHash === undefined ? undefined : user.passwordHash, expected)
      : user;
  if (!updated && Object.keys(expected).length) {
    return NextResponse.json(
      { message: "Thông tin đã thay đổi ở phiên khác. Hãy tải lại trang trước khi sửa tiếp." },
      { status: 409 },
    );
  }
  if (!updated && passwordHash !== undefined) {
    return NextResponse.json(
      { message: "Mật khẩu đã thay đổi ở phiên khác. Vui lòng đăng nhập lại." },
      { status: 409 },
    );
  }
  if (!updated) return NextResponse.json({ message: "Chưa đăng nhập." }, { status: 401 });
  if (passwordHash !== undefined) {
    const cookieStore = await cookies();
    cookieStore.set(COOKIE_NAME, signToken(updated.id, updated.passwordHash), authCookieOptions);
  }

  return NextResponse.json({ user: toPublicUser(updated) });
}
