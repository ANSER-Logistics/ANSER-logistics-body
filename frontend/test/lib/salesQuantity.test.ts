import { expect, it } from "vitest";
import { validSalesQuantity } from "@/lib/salesQuantity";

it.each([0.001, "2.750", 0.5, 1.001, 99999999999.999])("accepts %s", (q) => expect(validSalesQuantity(q)).toBe(true));
it.each([0, -1, 1.0001, "0.0001", true, null, 1e11])("rejects %s", (q) => expect(validSalesQuantity(q)).toBe(false));
