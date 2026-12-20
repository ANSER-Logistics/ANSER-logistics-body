import { NextResponse } from "next/server";
import { brainErrorToHttp, importEinvoice, matchEinvoice, type BrainEinvoice } from "@/server/brain";
import { getSessionUser } from "@/server/session";
import { listProducts } from "@/server/store/products";
import { getCompanySettings } from "@/server/store/settings";
import { layFileTaiLen } from "@/server/uploadGuard";

/**
 * Đọc một hoá đơn điện tử XML và khớp dòng hàng với mã trong kho.
 *
 * KHÔNG ghi gì: tệp không được lưu, kho không đổi. Kết quả là bản nháp để
 * người duyệt đối chiếu. Mã số thuế công ty lấy từ Cài đặt (không tin trình
 * duyệt) để biết hoá đơn là mua vào hay bán ra.
 */

const cat = (s: string, n: number) => s.slice(0, n);

/** Dòng cần khớp: dòng bản nháp với hoá đơn mua; dòng hàng hoá, khuyến mại với hoá đơn bán. */
function dongCanKhop(hd: BrainEinvoice) {
  const nguon = hd.nhap
    ? hd.nhap.dong.map((d) => ({ stt: d.stt, code: d.ma_ben_ban, name: d.ten, unit: d.don_vi }))
    : hd.chieu === "ban"
      ? hd.hoa_don.dong
          .filter((d) => d.tinh_chat === 1 || d.tinh_chat === 2)
          .map((d) => ({ stt: d.stt, code: d.ma, name: d.ten, unit: d.don_vi }))
      : [];
  return nguon;
}

export async function POST(request: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ message: "Chưa đăng nhập" }, { status: 401 });

  const kq = await layFileTaiLen(request);
  if (kq instanceof NextResponse) return kq;

  const maSoThue = (await getCompanySettings()).taxCode?.trim() ?? "";

  let hd: BrainEinvoice;
  try {
    hd = await importEinvoice(kq.file, maSoThue);
  } catch (error) {
    const { status, body, headers } = brainErrorToHttp(error);
    return NextResponse.json({ ...body, message: body.detail }, { status, headers });
  }

  const dong = dongCanKhop(hd);
  let khop: {
    /** Vị trí dòng trong danh sách đã gửi sang Brain (và trong bản nháp): khoá ghép duy nhất, vì STT trong XML có thể trùng. */
    viTri: number;
    stt: string;
    ten: string;
    trangThai: string;
    lyDo: string;
    sanPham: { code: string; name: string; unit: string } | null;
  }[] = [];
  let loiKhop: string | null = null;
  if (hd.chieu && dong.length > 0) {
    try {
      const sanPham = await listProducts();
      const theoId = new Map(sanPham.map((p) => [p.id, p]));
      const { matches } = await matchEinvoice({
        direction: hd.chieu,
        // Cắt đúng trần của Brain: một tên quá dài không được làm hỏng cả lượt khớp.
        lines: dong.map((d, index) => ({
          index,
          code: cat(d.code, 100),
          name: cat(d.name, 500),
          unit: cat(d.unit, 50),
        })),
        products: sanPham.map((p) => ({
          ref: p.id,
          code: cat(p.code, 100),
          name: cat(p.name, 500),
          unit: cat(p.unit, 50),
        })),
      });
      khop = matches.map((m) => {
        const p = m.ref ? theoId.get(m.ref) : undefined;
        return {
          viTri: m.index,
          stt: dong[m.index]?.stt ?? String(m.index + 1),
          ten: dong[m.index]?.name ?? "",
          trangThai: m.status,
          lyDo: m.reason,
          sanPham: p ? { code: p.code, name: p.name, unit: p.unit } : null,
        };
      });
    } catch (error) {
      // Đọc được hoá đơn thì vẫn trả hoá đơn; nói rõ phần khớp mã chưa chạy được.
      loiKhop = brainErrorToHttp(error).body.detail;
    }
  }

  return NextResponse.json({ ketQua: hd, khop, loiKhop, thieuMaSoThue: !maSoThue });
}
