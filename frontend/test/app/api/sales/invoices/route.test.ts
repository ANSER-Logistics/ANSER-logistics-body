import { beforeEach, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
vi.mock("@/server/db/client", () => import("@test/db"));
vi.mock("@/server/session", () => ({
  requireSessionUser: async () => ({ user: { role: "admin" } }),
}));
import { db, resetDb } from "@test/db";
import { inventoryTransactions, products, salesInvoices, warehouses } from "@/server/db/schema";
import { POST as sale } from "@/app/api/sales/invoices/route";
beforeEach(resetDb);
const request = (body: unknown) => new Request("http://localhost", { method: "POST", body: JSON.stringify(body) });
async function product(stock = 10) {
  const [w] = await db.insert(warehouses).values({ name: "A" }).returning();
  const [p] = await db
    .insert(products)
    .values({ name: "Oil", code: "A", warehouseId: w.id, unit: "L", stock, price: 10000 })
    .returning();
  return { w, p };
}
it("từ chối giá cũ và giữ tồn kho, chấp nhận giá vừa xác nhận", async () => {
  const { p } = await product();
  await db.update(products).set({ price: 15000 }).where(eq(products.id, p.id));
  const old = await sale(
    request({ customerName: "Lan", items: [{ productId: p.id, quantity: 2, expectedUnitPrice: 10000 }] }),
  );
  expect(old.status).toBe(409);
  expect(await db.select().from(salesInvoices)).toEqual([]);
  expect(await db.select().from(inventoryTransactions)).toEqual([]);
  expect((await db.select().from(products))[0].stock).toBe(10);
  const res = await sale(
    request({ customerName: "Lan", items: [{ productId: p.id, quantity: 2, expectedUnitPrice: 15000 }] }),
  );
  expect(res.status).toBe(201);
  expect((await res.json()).invoice.total).toBe(30000);
});
it("API yêu cầu giá đã xem", async () => {
  const { p } = await product();
  const res = await sale(request({ customerName: "Lan", items: [{ productId: p.id, quantity: 1 }] }));
  expect(res.status).toBe(400);
  expect((await res.json()).message).toContain("tải lại trang");
});

it("không lập hoá đơn hoặc trừ tồn khi giá bán bằng 0", async () => {
  const { p } = await product();
  await db.update(products).set({ price: 0 }).where(eq(products.id, p.id));
  const res = await sale(
    request({ customerName: "Lan", items: [{ productId: p.id, quantity: 1, expectedUnitPrice: 0 }] }),
  );
  expect(res.status).toBe(400);
  expect(await db.select().from(salesInvoices)).toEqual([]);
  expect(await db.select().from(inventoryTransactions)).toEqual([]);
  expect((await db.select().from(products))[0].stock).toBe(10);
});
