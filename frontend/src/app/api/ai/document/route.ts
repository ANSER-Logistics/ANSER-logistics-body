import { NextResponse } from "next/server";
import { BaoGiaDaDoi, duLieuBieuMau, YeuCauKhongHopLe, type YeuCauBieuMau } from "@/server/bieuMau";
import { brainErrorToHttp, renderDocument } from "@/server/brain";
import { getSessionUser } from "@/server/session";

const MAU = ["bao_gia", "de_nghi_thanh_toan", "bien_ban_giao_nhan", "doi_chieu_cong_no"];

/** Tạo một biểu mẫu Word từ dữ liệu trong hệ thống. Tệp không được lưu lại. */
export async function POST(request: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Chưa đăng nhập" }, { status: 401 });

  const body = (await request.json().catch(() => null)) as YeuCauBieuMau | null;
  if (!body || !MAU.includes(body.mau)) {
    return NextResponse.json({ error: "Loại biểu mẫu không hợp lệ." }, { status: 400 });
  }

  try {
    return NextResponse.json(await renderDocument(await duLieuBieuMau(body)));
  } catch (error) {
    if (error instanceof BaoGiaDaDoi) return NextResponse.json({ error: error.message }, { status: 409 });
    if (error instanceof YeuCauKhongHopLe) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    const { status, body: loi, headers } = brainErrorToHttp(error);
    return NextResponse.json(loi, { status, headers });
  }
}
