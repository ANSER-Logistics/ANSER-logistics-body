import { expect, it, vi } from "vitest";
vi.mock("@/server/db/client", () => import("@test/db"));
import { db } from "@test/db";
import { products, salesInvoiceItems, warehouses, inventoryTransactions } from "@/server/db/schema";
import { createInvoice } from "@/server/store/sales";

it("rounds each entered line and deducts exact quantities for a repeated product", async () => {
  const [warehouse] = await db.insert(warehouses).values({ name: "Kho A" }).returning();
  const [product] = await db
    .insert(products)
    .values({
      code: "A",
      name: "Dầu",
      warehouseId: warehouse.id,
      stock: 3.75,
      price: 33333,
    })
    .returning();
  const invoice = await createInvoice({
    customerName: "Khách mẫu",
    items: [2.75, 0.5, 0.5].map((quantity) => ({ productId: product.id, quantity })),
  });
  expect(invoice.total).toBe(91666 + 16667 + 16667);
  const lines = await db.select().from(salesInvoiceItems);
  expect(lines.map((line) => line.lineTotal).sort()).toEqual([16667, 16667, 91666]);
  expect((await db.select().from(products))[0].stock).toBe(0);
  expect((await db.select().from(inventoryTransactions)).map((t) => t.quantity).sort()).toEqual([-0.5, -0.5, -2.75]);
});
