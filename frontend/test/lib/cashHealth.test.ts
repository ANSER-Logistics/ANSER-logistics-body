import { expect, it } from "vitest";
import { knownTotal, partnerKind, workingCapital } from "@/lib/cashHealth";
it("phân biệt bảng thiếu dữ liệu với giá trị 0", () => {
  expect(knownTotal([])).toBeNull();
  expect(knownTotal([100000, null])).toBeNull();
  expect(knownTotal([undefined, 500])).toBeNull();
  expect(knownTotal([0, 100])).toBe(100);
  expect(workingCapital(100000, 200000, null)).toBeNull();
  expect(workingCapital(100000, null, 50000)).toBeNull();
  expect(workingCapital(null, 200000, 50000)).toBeNull();
  expect(workingCapital(100000, 200000, 0)).toBe(300000);
});
it("chỉ phân loại đối tác khi biết rõ vai trò", () => {
  expect(partnerKind("")).toBeNull();
  expect(partnerKind("khác")).toBeNull();
  expect(partnerKind("khách hàng")).toBe("customer");
  expect(partnerKind("nhà cung cấp")).toBe("supplier");
});
