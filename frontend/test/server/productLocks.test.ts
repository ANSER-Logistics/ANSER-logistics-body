import { it, expect } from "vitest";
import { compareProductIds, isDeadlock } from "@/server/productLocks";
it("khoá UUID cùng thứ tự và không đổi thứ tự dòng gốc", () => {
  const original = ["b", "A", "C"];
  expect([...original].sort(compareProductIds)).toEqual(["A", "b", "C"]);
  expect(original).toEqual(["b", "A", "C"]);
  expect(compareProductIds("a", "A")).toBe(0);
});
it("nhận diện mã khoá chéo do Drizzle bọc", () => {
  const pg = Object.assign(new Error("postgres"), { code: "40P01" });
  expect(isDeadlock(pg)).toBe(true);
  expect(isDeadlock(new Error("Failed query", { cause: pg }))).toBe(true);
  expect(isDeadlock(new Error("other"))).toBe(false);
});
