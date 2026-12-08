/**
 * Kiểm mã số thuế Việt Nam bằng chính số kiểm tra của nó, không cần mạng.
 *
 * BẢN SAO có chủ đích của `src/core/tax_id.py` bên Brain (repo ANSER_AI_Logistics):
 * đổi luật ở một bên thì đổi bên kia. Bên đó đã đối chiếu công thức trên mã số
 * thuế thật, 0 mã sai.
 *
 *   N10 = 10 − (Σ Ni × Wi  mod 11),  W = [31, 29, 23, 19, 17, 13, 7, 5, 3]
 *
 * Mã 13 số là chi nhánh: 10 số của đơn vị chủ quản + 3 số từ 001. Mã 12 số là
 * số định danh cá nhân (Thông tư 86/2024/TT-BTC), không có số kiểm tra.
 *
 * Hàm này KHÔNG nói mã số thuế có tồn tại hay doanh nghiệp còn hoạt động hay
 * không.
 */

const TRONG_SO = [31, 29, 23, 19, 17, 13, 7, 5, 3];

export type KetQuaMST = {
  /** Dạng chuẩn để lưu: bỏ khoảng trắng và dấu chấm, chi nhánh viết `-001`. */
  chuan: string;
  /** `false` = sai chắc chắn; `null` = đúng khuôn nhưng không đối chiếu được, hoặc để trống. */
  hopLe: boolean | null;
  lyDo: string;
};

export function kiemMaSoThue(ma: string | null | undefined): KetQuaMST {
  const goc = (ma ?? "").replace(/[\s.]/g, "");
  if (!goc) return { chuan: "", hopLe: null, lyDo: "" };

  if (/^\d{12}$/.test(goc)) {
    return {
      chuan: goc,
      hopLe: null,
      lyDo: "Số định danh cá nhân 12 số: đúng khuôn, không có số kiểm tra để đối chiếu.",
    };
  }

  const m = /^(\d{10})(?:-?(\d{3}))?$/.exec(goc);
  if (!m) {
    return {
      chuan: goc,
      hopLe: false,
      lyDo: "Mã số thuế gồm 10 số, hoặc 13 số cho chi nhánh (0123456789-001), hoặc 12 số định danh cá nhân.",
    };
  }

  const [, chinh, chiNhanh] = m;
  const chuan = chiNhanh ? `${chinh}-${chiNhanh}` : chinh;
  const tong = TRONG_SO.reduce((s, w, i) => s + w * Number(chinh[i]), 0);
  const mongDoi = 10 - (tong % 11);
  if (Number(chinh[9]) !== mongDoi) {
    return { chuan, hopLe: false, lyDo: "Sai số kiểm tra: có chữ số gõ nhầm." };
  }
  if (chiNhanh === "000") {
    return { chuan, hopLe: false, lyDo: "Số thứ tự chi nhánh phải từ 001 trở lên." };
  }
  return { chuan, hopLe: true, lyDo: "" };
}
