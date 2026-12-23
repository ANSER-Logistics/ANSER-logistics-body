import { it, vi, expect, beforeEach } from "vitest";
vi.mock("@/server/db/client", () => import("@test/db"));
vi.mock("@/server/session", () => ({
  requireSessionUser: async () => ({ user: { role: "admin" } }),
  requireAdminUser: async () => ({ user: { role: "admin" } }),
}));
import { db, resetDb } from "@test/db";
import { warehouses } from "@/server/db/schema";
import { POST } from "@/app/api/inventory/transactions/route";
import { POST as sale } from "@/app/api/sales/invoices/route";
import { GET } from "@/app/api/reports/summary/route";
import { createProduct } from "@/server/store/products";
import { getOrCreateCategoryByName } from "@/server/store/categories";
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
it("vẫn hiện nhóm tồn khi toàn bộ hàng chưa phân loại", async () => {
  const p = await (await setup())("A");
  expect((await add(p, 10, 20000)).status).toBe(201);
  const s = await summary();
  expect(s.stockByCategory.length).toBeGreaterThan(0);
});
it("phân biệt nhóm tự động với danh mục cùng tên", async () => {
  const create = await setup();
  const c = await getOrCreateCategoryByName("Không rõ danh mục");
  for (const [p, n] of [
    [await create("A", c.id), 1],
    [await create("B"), 2],
  ] as const) {
    expect((await add(p, 5, 20000)).status).toBe(201);
    expect((await sell(p.id, n)).status).toBe(201);
  }
  const s = await summary();
  expect(s.totalRevenue).toBe(75000);
  expect(s.revenueByCategory).toMatchObject([
    { label: "Không rõ danh mục", revenue: 25000 },
    { label: "Không rõ danh mục (tự động)", revenue: 50000 },
  ]);
  expect(new Set(s.revenueByCategory.map((r: { label: string }) => r.label)).size).toBe(2);
});
it("lấy cả hàng chưa phân loại để tính tỷ lệ tồn", async () => {
  const create = await setup();
  const c = await getOrCreateCategoryByName("Dầu");
  const a = await create("A", c.id),
    b = await create("B");
  expect((await add(a, 2, 20000)).status).toBe(201);
  expect((await add(b, 10, 20000)).status).toBe(201);
  const s = await summary();
  expect(s.totalProducts).toBe(2);
  expect(s.stockByCategory).toEqual([
    { label: "Dầu", pct: 20 },
    { label: "Không rõ danh mục", pct: 100 },
  ]);
});
it("không thêm nhóm rỗng khi hàng đã phân loại", async () => {
  const create = await setup();
  const c = await getOrCreateCategoryByName("Dầu");
  const a = await create("A", c.id);
  expect((await add(a, 2, 20000)).status).toBe(201);
  const s = await summary();
  expect(s.stockByCategory).toEqual([{ label: "Dầu", pct: 100 }]);
});
