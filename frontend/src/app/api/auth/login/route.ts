import { blockedDemo } from "@/server/demo";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { authCookieOptions, COOKIE_NAME, signToken } from "@/server/auth";
import { checkLoginRateLimit } from "@/server/rateLimit";
import { findUserByEmail, toPublicUser } from "@/server/store/users";

export async function POST(request: Request) {
  const { email, password } = await request.json().catch(() => ({}));

  if (typeof email !== "string" || typeof password !== "string" || !email || !password) {
    return NextResponse.json({ message: "Thiếu email hoặc mật khẩu." }, { status: 400 });
  }

  // Giới hạn theo IP + email (không chỉ IP) — tránh 1 IP chia sẻ (NAT văn phòng) bị khoá
  // chung vì 1 người gõ sai mật khẩu nhiều lần.
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
  const attempt = checkLoginRateLimit(`${ip}:${String(email).toLowerCase()}`);
  if (!attempt.allowed) {
    const reason = attempt.allFailed ? "Đăng nhập sai quá nhiều lần." : "Bạn đã đạt giới hạn số lượt đăng nhập.";
    const wait = attempt.retryAfter >= 60 ? `${Math.ceil(attempt.retryAfter / 60)} phút` : `${attempt.retryAfter} giây`;
    return NextResponse.json(
      { message: `${reason} Vui lòng thử lại sau ${wait}.` },
      { status: 429, headers: { "Retry-After": String(attempt.retryAfter) } },
    );
  }

  const user = await findUserByEmail(email);
  if (!user || blockedDemo(user.email) || !(await bcrypt.compare(password, user.passwordHash))) {
    attempt.recordFailure();
    return NextResponse.json({ message: "Email hoặc mật khẩu không đúng." }, { status: 401 });
  }

  const cookieStore = await cookies();
  cookieStore.set(COOKIE_NAME, signToken(user.id, user.passwordHash), authCookieOptions);

  return NextResponse.json({ user: toPublicUser(user) });
}
