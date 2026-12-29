import { it, vi, expect, beforeEach } from "vitest";
vi.mock("@/server/db/client", () => import("@test/db"));
vi.mock("@/server/session", () => ({
  requireSessionUser: async () => ({ user: { role: "admin" } }),
  requireAdminUser: async () => ({ user: { role: "admin" } }),
}));
import { db, resetDb } from "@test/db";
import { inventoryTransactions as tx, warehouses, salesInvoices } from "@/server/db/schema";
import { POST } from "@/app/api/inventory/transactions/route";
import { POST as sale } from "@/app/api/sales/invoices/route";
import { GET } from "@/app/api/reports/summary/route";
import { createProduct } from "@/server/store/products";
beforeEach(async () => {
  await resetDb();
});
const req = (data: unknown) => new Request("http://localhost/api/test", { method: "POST", body: JSON.stringify(data) });
async function setup() {
  const [w] = await db.insert(warehouses).values({ name: "Kho A" }).returning();
  return (name: string, categoryId: string | null = null) =>
    createProduct({ name, categoryId, warehouseId: w.id, stock: 0, price: 25000, unit: "L", cost: null });
}
const add = (p: { id: string; warehouseId: string }, quantity: number, unitCost: unknown) =>
  POST(req({ type: "import", productId: p.id, expectedWarehouseId: p.warehouseId, quantity, unitCost }));
const sell = (productId: string, quantity: number) =>
  sale(req({ customerName: "Lan", items: [{ productId, quantity }] }));
const summary = async () => (await GET()).json();
it.each([
  ["2026-12-31T16:59:59Z", "31/12/2026"],
  ["2026-12-31T17:00:00Z", "1/1/2027"],
  ["2026-12-31T17:05:00Z", "1/1/2027"],
  ["2027-01-01T05:00:00Z", "1/1/2027"],
])("ngày phiếu nhập và hoá đơn gần đây theo giờ Việt Nam tại %s", async (instant, expected) => {
  const p = await (await setup())("A");
  expect((await add(p, 10, 20000)).status).toBe(201);
  expect((await sell(p.id, 1)).status).toBe(201);
  const createdAt = new Date(instant);
  await db.update(tx).set({ createdAt });
  await db.update(salesInvoices).set({ createdAt });
  const s = await summary();
  expect([s.recentImports[0].date, s.recentInvoices[0].date]).toEqual([expected, expected]);
});
