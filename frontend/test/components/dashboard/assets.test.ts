import { it, expect } from "vitest";
import { parseAsset } from "@/components/dashboard/HoSoNghiaVu";
it.each(["-500000000", "1e9", "1a", "1.00", "9007199254740992"])("từ chối %s", (v) => {
  expect(parseAsset(v)).toBeUndefined();
});
it("phân biệt số 0 với ô trống và đọc tiền theo nhóm nghìn", () => {
  expect(parseAsset("0")).toBe(0);
  expect(parseAsset("")).toBeNull();
  expect(parseAsset("500.000.000")).toBe(500000000);
});
