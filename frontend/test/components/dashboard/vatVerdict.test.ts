import { expect, it } from "vitest";
import { vatVerdict } from "@/components/dashboard/vatVerdict";
const base = { số_mã: 1, chưa_gắn_cờ: 0, không_tra_được: 0, "tra_ra_10%": 0, "tra_ra_8%": 0 };
it("phân biệt tệp trống", () => expect(vatVerdict({ ...base, số_mã: 0 }).message).toContain("Không có mã"));
it.each([{ không_tra_được: 1 }, { chưa_gắn_cờ: 1, "tra_ra_8%": 1 }, { "tra_ra_10%": 1 }, {}])(
  "chờ kế toán xác nhận %o",
  (extra) => {
    const result = vatVerdict({ ...base, ...extra });
    expect(result.complete).toBe(false);
    expect(result.message).toContain("Kế toán");
  },
);
it("chỉ mô tả phần đã kiểm tra", () =>
  expect(vatVerdict({ ...base, "tra_ra_8%": 1 })).toEqual({
    complete: true,
    message: "Không phát hiện bất thường trong 1 mã đã kiểm tra.",
  }));
