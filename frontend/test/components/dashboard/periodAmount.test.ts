import { it, expect } from "vitest";
import { periodAmount } from "@/components/dashboard/periodAmount";
const unknown = { money_impact: null };
const known = { money_impact: 5000000 };
it("không coi tổng mặc định bằng 0 là số tiền đã biết", () => {
  expect(periodAmount({ tổng_tiền_ảnh_hưởng: 0, số_phát_hiện_chưa_quy_ra_tiền: 1 }, [unknown])).toEqual({
    total: null,
    note: "1 khoản chưa quy ra tiền",
  });
});
it("đếm khoản thiếu khi phản hồi cũ chỉ có chi tiết", () => {
  expect(periodAmount({ tổng_tiền_ảnh_hưởng: 5000000 }, [known, unknown])).toEqual({
    total: 5000000,
    note: "Tạm tính · 1 khoản chưa quy ra tiền",
  });
});
it("giữ số 0 thật và phân biệt tổng bị thiếu", () => {
  expect(periodAmount({ tổng_tiền_ảnh_hưởng: 0 }, [{ money_impact: 0 }])).toEqual({ total: 0, note: undefined });
  expect(periodAmount({}, [known]).total).toBeNull();
});
