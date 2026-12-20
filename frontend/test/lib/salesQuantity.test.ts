import { expect, it } from "vitest";
import { salesLineTotal, validSalesQuantity } from "@/lib/salesQuantity";

it.each([0.001, "2.750", 0.5, 1.001, 99999999999.999])("accepts %s", (q) => expect(validSalesQuantity(q)).toBe(true));
it.each([0, -1, 1.0001, "0.0001", true, null, 1e11])("rejects %s", (q) => expect(validSalesQuantity(q)).toBe(false));

// 33500 × 1.001 là 33533.49999999999 trong số thực, nên Math.round ra 33533; tính theo phần nghìn thì ra đúng 33534.
it.each([
  [33500, 1.001, 33534],
  [33333, 2.75, 91666],
  [1, 0.5, 1],
  [400, 0.001, 0],
])("salesLineTotal(%s, %s) = %s", (price, quantity, total) => expect(salesLineTotal(price, quantity)).toBe(total));
