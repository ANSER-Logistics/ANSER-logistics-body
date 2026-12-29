import { it, vi, expect, beforeEach } from "vitest";
vi.mock("@/server/db/client", () => import("@test/db"));
vi.mock("@/server/session", () => ({
  requireSessionUser: async () => ({ user: { role: "admin" } }),
  requireAdminUser: async () => ({ user: { role: "admin" } }),
}));
import { db, resetDb } from "@test/db";
import { products, inventoryTransactions as tx, warehouses } from "@/server/db/schema";
import { POST } from "@/app/api/inventory/transactions/route";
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
it.each(["0x10", "1e3", 1.5, false, 2147483648, -1, { bad: true }])(
  "từ chối đơn giá %j trước khi ghi phiếu",
  async (cost) => {
    const p = await (await setup())("A");
    expect((await add(p, 2, cost)).status).toBe(400);
    expect((await db.select().from(products))[0]).toMatchObject({ stock: 0, cost: null });
    expect(await db.select().from(tx)).toHaveLength(0);
  },
);
it.each([
  [null, null],
  [" ", null],
  [0, 0],
  [" 20000 ", 20000],
  [2147483647, 2147483647],
])("giữ đơn giá %j", async (cost, expected) => {
  const p = await (await setup())("A");
  expect((await add(p, 2, cost)).status).toBe(201);
  expect((await db.select().from(tx))[0].unitCost).toBe(expected);
});
it("cho nhập sát trần, từ chối phiếu vượt trần", async () => {
  const p = await (await setup())("A");
  expect((await add(p, 99999999999.998, null)).status).toBe(201);
  expect((await add(p, 0.001, null)).status).toBe(201);
  const r = await add(p, 0.001, null);
  const [item] = await db.select().from(products);
  expect(item.stock).toBe(99999999999.999);
  expect(await db.select().from(tx)).toHaveLength(2);
  expect(r.status).toBe(400);
});
