"use client";

import type { BrainObligationProfile } from "@/server/brain";

/**
 * Hồ sơ doanh nghiệp để tính hạn. Mỗi câu có "Chưa rõ" và đó là mặc định:
 * thiếu thông tin thì dòng hạn vẫn hiện kèm câu hỏi, không bị giấu.
 */

const O_NHAP =
  "w-full rounded-lg border border-white/[0.1] bg-black/30 px-3 py-2 text-sm text-zinc-100 focus:border-sky-500 focus:outline-none";

type CoKhong =
  | "co_lao_dong"
  | "dong_bhxh_hang_thang"
  | "cho_thue_lai_lao_dong"
  | "co_giay_phep_moi_truong"
  | "nop_phi_duong_bo_theo_nam"
  | "dung_hoa_don_dien_tu";

const CAU_CO_KHONG: [CoKhong, string][] = [
  ["co_lao_dong", "Có thuê người lao động"],
  ["dong_bhxh_hang_thang", "Đóng bảo hiểm xã hội theo tháng"],
  ["cho_thue_lai_lao_dong", "Có cho thuê lại lao động"],
  ["co_giay_phep_moi_truong", "Có giấy phép hoặc đăng ký môi trường"],
  ["nop_phi_duong_bo_theo_nam", "Xe nộp phí đường bộ theo năm"],
  ["dung_hoa_don_dien_tu", "Phát hành hoá đơn điện tử"],
];

const GIAY_XE = [
  ["phu_hieu_het_han", "Phù hiệu hết hạn"],
  ["kiem_dinh_het_han", "Kiểm định hết hạn"],
  ["bao_hiem_het_han", "Bảo hiểm hết hạn"],
] as const;

export function parseAsset(raw: string) {
  if (raw === "") return null;
  if (!/^(?:\d+|\d{1,3}(?:\.\d{3})+)$/.test(raw)) return undefined;
  const value = Number(raw.replaceAll(".", ""));
  return Number.isSafeInteger(value) ? value : undefined;
}

export default function HoSoNghiaVu({
  hoSo,
  doi,
  invalid,
  setInvalid,
}: {
  hoSo: BrainObligationProfile;
  invalid: Record<number, string>;
  setInvalid: (next: Record<number, string>) => void;
  doi: (moi: BrainObligationProfile) => void;
}) {
  const dat = (them: Partial<BrainObligationProfile>) => doi({ ...hoSo, ...them });
  const xe = hoSo.phuong_tien ?? [];
  const taiSan = (nam: number) => hoSo.tong_tai_san?.find((x) => x.nam === nam)?.so_tien ?? "";
  const datTaiSan = (nam: number, chu: string) => {
    const khac = (hoSo.tong_tai_san ?? []).filter((x) => x.nam !== nam);
    const so = parseAsset(chu);
    if (so === undefined) {
      setInvalid({ ...invalid, [nam]: chu });
      return;
    }
    const next = { ...invalid };
    delete next[nam];
    setInvalid(next);
    dat({ tong_tai_san: so !== null ? [...khac, { nam, so_tien: so }] : khac });
  };

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <label className="space-y-1 text-xs text-zinc-400">
          Kỳ khai thuế GTGT, TNCN
          <select
            className={O_NHAP}
            value={hoSo.ky_khai_thue ?? ""}
            onChange={(e) => dat({ ky_khai_thue: (e.target.value || null) as "thang" | "quy" | null })}
          >
            <option value="">Chưa rõ</option>
            <option value="thang">Theo tháng</option>
            <option value="quy">Theo quý</option>
          </select>
        </label>
        <label className="space-y-1 text-xs text-zinc-400">
          Loại hình
          <select
            className={O_NHAP}
            value={hoSo.loai_hinh ?? ""}
            onChange={(e) => dat({ loai_hinh: (e.target.value || null) as "dntn_hop_danh" | "khac" | null })}
          >
            <option value="">Chưa rõ</option>
            <option value="dntn_hop_danh">Doanh nghiệp tư nhân, hợp danh</option>
            <option value="khac">Loại khác (TNHH, cổ phần…)</option>
          </select>
        </label>
        <label className="space-y-1 text-xs text-zinc-400">
          Tỉnh, thành đặt trụ sở
          <input
            className={O_NHAP}
            maxLength={60}
            value={hoSo.tinh ?? ""}
            onChange={(e) => dat({ tinh: e.target.value || null })}
          />
        </label>
        {CAU_CO_KHONG.map(([truong, nhan]) => (
          <label key={truong} className="space-y-1 text-xs text-zinc-400">
            {nhan}
            <select
              className={O_NHAP}
              value={hoSo[truong] === true ? "co" : hoSo[truong] === false ? "khong" : ""}
              onChange={(e) => dat({ [truong]: e.target.value === "" ? null : e.target.value === "co" })}
            >
              <option value="">Chưa rõ</option>
              <option value="co">Có</option>
              <option value="khong">Không</option>
            </select>
          </label>
        ))}
        <label className="space-y-1 text-xs text-zinc-400">
          Phòng cháy: kho, cơ sở thuộc (Nghị định 105/2025)
          <select
            className={O_NHAP}
            value={hoSo.pccc ?? ""}
            onChange={(e) => dat({ pccc: (e.target.value || null) as BrainObligationProfile["pccc"] })}
          >
            <option value="">Chưa rõ</option>
            <option value="phu_luc_2">Phụ lục II</option>
            <option value="phu_luc_1">Chỉ Phụ lục I</option>
            <option value="khong">Không thuộc</option>
          </select>
        </label>
        <label className="space-y-1 text-xs text-zinc-400">
          Ngày bắt đầu nghỉ Tết
          <input
            type="date"
            className={O_NHAP}
            value={hoSo.ngay_bat_dau_nghi_tet ?? ""}
            onChange={(e) => dat({ ngay_bat_dau_nghi_tet: e.target.value || null })}
          />
        </label>
        {[2025, 2026].map((nam) => (
          <label key={nam} className="space-y-1 text-xs text-zinc-400">
            Tổng tài sản ngày 31/12/{nam} (đồng)
            <input
              inputMode="numeric"
              className={O_NHAP}
              aria-invalid={nam in invalid}
              value={invalid[nam] ?? taiSan(nam)}
              onChange={(e) => datTaiSan(nam, e.target.value)}
            />
            {nam in invalid && <span role="alert">Nhập số nguyên không âm, ví dụ 500.000.000.</span>}
          </label>
        ))}
      </div>

      <div className="space-y-2">
        <p className="text-xs font-semibold text-zinc-300">Giấy tờ xe (nhập ngày ghi trên giấy)</p>
        {xe.map((x, i) => (
          <div key={i} className="grid items-end gap-2 sm:grid-cols-[1fr_1fr_1fr_1fr_auto]">
            <label className="space-y-1 text-xs text-zinc-500">
              Tên hoặc biển số
              <input
                className={O_NHAP}
                maxLength={60}
                value={x.ten}
                onChange={(e) => dat({ phuong_tien: xe.map((y, j) => (j === i ? { ...y, ten: e.target.value } : y)) })}
              />
            </label>
            {GIAY_XE.map(([truong, nhan]) => (
              <label key={truong} className="space-y-1 text-xs text-zinc-500">
                {nhan}
                <input
                  type="date"
                  className={O_NHAP}
                  value={x[truong] ?? ""}
                  onChange={(e) =>
                    dat({
                      phuong_tien: xe.map((y, j) => (j === i ? { ...y, [truong]: e.target.value || null } : y)),
                    })
                  }
                />
              </label>
            ))}
            <button
              type="button"
              onClick={() => dat({ phuong_tien: xe.filter((_, j) => j !== i) })}
              className="rounded-lg px-3 py-2 text-xs text-zinc-500 hover:text-red-300"
            >
              Bỏ
            </button>
          </div>
        ))}
        <button
          type="button"
          onClick={() => dat({ phuong_tien: [...xe, { ten: "" }] })}
          className="text-xs font-semibold text-sky-400 hover:underline"
        >
          + Thêm xe
        </button>
      </div>
    </div>
  );
}
