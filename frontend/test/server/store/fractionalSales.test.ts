import { beforeEach, expect, it, vi } from "vitest";
vi.mock("@/server/db/client", () => import("@test/db"));
import { db, resetDb } from "@test/db";
import { duLieuBieuMau } from "@/server/bieuMau";
import { products, salesInvoiceItems, salesInvoices, warehouses, inventoryTransactions } from "@/server/db/schema";
import { createInvoice, InvoiceAmountError } from "@/server/store/sales";

beforeEach(resetDb);

async function seed(...rows: { price: number; stock: number }[]) {
  const [warehouse] = await db.insert(warehouses).values({ name: "Kho A" }).returning();
  return db
    .insert(products)
    .values(rows.map((row, i) => ({ code: `SP-${i}`, name: `Dầu ${i}`, warehouseId: warehouse.id, ...row })))
    .returning();
}

async function expectNothingWritten(stocks: number[]) {
  expect((await db.select().from(products).orderBy(products.code)).map((p) => p.stock)).toEqual(stocks);
  expect(await db.select().from(salesInvoices)).toEqual([]);
  expect(await db.select().from(salesInvoiceItems)).toEqual([]);
  expect(await db.select().from(inventoryTransactions)).toEqual([]);
}

it("rounds each entered line and deducts exact quantities for a repeated product", async () => {
  const [product] = await seed({ price: 33333, stock: 3.75 });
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

it("rejects an invoice with a line that rounds to 0₫, even next to a priced line", async () => {
  const [cheap, priced] = await seed({ price: 400, stock: 70000 }, { price: 33500, stock: 10 });
  const sale = createInvoice({
    customerName: "Khách mẫu",
    items: [
      { productId: cheap.id, quantity: 0.001 },
      { productId: priced.id, quantity: 1 },
    ],
  });
  await expect(sale).rejects.toThrow(InvoiceAmountError);
  await expect(sale).rejects.toThrow("0₫");
  await expectNothingWritten([70000, 10]);
});

it.each([
  ["one line", [2000]],
  ["the sum of two lines", [1000, 1000]],
])("rejects %s above the safe bigint money limit before writing", async (_, quantities) => {
  const [product] = await seed({ price: 5_000_000_000_000, stock: 3000 });
  const sale = createInvoice({
    customerName: "Khách mẫu",
    items: quantities.map((quantity) => ({ productId: product.id, quantity })),
  });
  await expect(sale).rejects.toThrow(InvoiceAmountError);
  await expectNothingWritten([3000]);
});

it("prices a quote line exactly like the invoice line", async () => {
  const [product] = await seed({ price: 33500, stock: 10 });
  const items = [{ productId: product.id, quantity: 1.001, expectedUnitPrice: 33500 }];
  const quote = await duLieuBieuMau({ mau: "bao_gia", customerName: "Khách mẫu", items });
  const invoice = await createInvoice({ customerName: "Khách mẫu", items });
  expect(quote.dong?.[0].thanh_tien).toBe(33534);
  expect(invoice.total).toBe(33534);
});
