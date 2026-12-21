import { it, expect } from "vitest";
import { carrierKey } from "@/lib/carrierKey";
it("phân biệt hai nhà xe khi tên tệp giống nhau và ô nhà xe để trống", () => {
  const a = { nha_xe: "A" },
    b = { nha_xe: "B" };
  expect(carrierKey("", [a])).not.toBe(carrierKey("", [b]));
  expect(carrierKey("", [a, b, a])).toBe(carrierKey("", [b, a]));
  expect(carrierKey(" C ", [b])).toBe("C");
  expect(carrierKey("", [])).toBe("");
});
