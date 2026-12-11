import { NextResponse } from "next/server";
import { brainErrorToHttp, getLegalUpdates } from "@/server/brain";
import { getSessionUser } from "@/server/session";

/**
 * Văn bản pháp luật mới, cho trang "Văn bản mới".
 *
 * Mọi tài khoản đã đăng nhập đều xem được (chốt 30/11/2026: khách đọc thẳng);
 * nội dung là văn bản công khai. Không có tham số nào của người dùng đi ra
 * ngoài: chỉ một cờ "đọc lại ngay".
 */
export async function POST(request: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ message: "Chưa đăng nhập" }, { status: 401 });

  const body = (await request.json().catch(() => null)) as { lamMoi?: unknown } | null;

  try {
    return NextResponse.json(await getLegalUpdates(body?.lamMoi === true));
  } catch (error) {
    const { status, body: loi, headers } = brainErrorToHttp(error);
    return NextResponse.json({ ...loi, message: loi.detail }, { status, headers });
  }
}
