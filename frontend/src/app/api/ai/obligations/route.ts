import { NextResponse } from "next/server";
import { brainErrorToHttp, getObligations, type BrainObligationProfile } from "@/server/brain";
import { getSessionUser } from "@/server/session";

/**
 * Hạn nghĩa vụ sắp tới. Mọi tài khoản đã đăng nhập đều xem được.
 *
 * Hồ sơ doanh nghiệp chỉ đi từ Body sang Brain (cùng hệ thống). Brain kiểm
 * từng trường và từ chối trường lạ, nên ở đây không lặp lại phép kiểm.
 */
export async function POST(request: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ message: "Chưa đăng nhập" }, { status: 401 });

  const body = (await request.json().catch(() => null)) as {
    hoSo?: BrainObligationProfile;
    soNgay?: unknown;
  } | null;
  if (!body || typeof body.hoSo !== "object" || body.hoSo === null) {
    return NextResponse.json({ message: "Thiếu hồ sơ doanh nghiệp." }, { status: 400 });
  }
  const soNgay = typeof body.soNgay === "number" ? body.soNgay : 60;

  try {
    return NextResponse.json(await getObligations(body.hoSo, soNgay));
  } catch (error) {
    const { status, body: loi, headers } = brainErrorToHttp(error);
    return NextResponse.json({ ...loi, message: loi.detail }, { status, headers });
  }
}
