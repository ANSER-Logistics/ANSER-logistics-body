import { kiemMaSoThue } from "@/lib/maSoThue";
import { khachTrungMaSoThue } from "@/server/store/customers";

/**
 * Đọc mã số thuế người dùng gửi lên: mã sai thì trả câu lỗi, mã đúng thì trả
 * dạng chuẩn để lưu. Trùng với khách khác chỉ CẢNH BÁO: một công ty có thể được
 * tạo hai lần có chủ đích (hai kho, hai người liên hệ), người dùng quyết.
 */
export async function docMaSoThue(
  giaTri: unknown,
  boQuaId?: string,
): Promise<{ luu: string | null; loi?: string; canhBao?: string }> {
  if (giaTri !== undefined && giaTri !== null && typeof giaTri !== "string") {
    return { luu: null, loi: "Mã số thuế phải là chuỗi ký tự." };
  }
  const kq = kiemMaSoThue(giaTri);
  if (!kq.chuan) return { luu: null };
  if (kq.hopLe === false) return { luu: null, loi: kq.lyDo };

  const trung = await khachTrungMaSoThue(kq.chuan, boQuaId);
  return {
    luu: kq.chuan,
    canhBao: trung.length
      ? `Mã số thuế ${kq.chuan} cũng đang gắn với: ${trung.map((t) => t.name).join(", ")}.`
      : undefined,
  };
}
