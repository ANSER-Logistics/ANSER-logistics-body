import { beforeEach, expect, it, vi } from "vitest";
vi.mock("@/server/db/client", () => import("@test/db"));
vi.mock("@/server/session", () => ({
  requireAdminUser: async () => ({ user: { role: "admin" } }),
  requireSessionUser: async () => ({ user: { role: "admin" } }),
}));
import { db, resetDb } from "@test/db";
import { products, warehouses, inventoryTransactions } from "@/server/db/schema";
import { POST } from "@/app/api/products/route";
import { POST as postTransaction } from "@/app/api/inventory/transactions/route";
import { createProduct } from "@/server/store/products";

beforeEach(resetDb);
const request = (body: unknown) => new Request("http://localhost", { method: "POST", body: JSON.stringify(body) });
async function example() {
  const [w] = await db.insert(warehouses).values({ name: "Kho A" }).returning();
  return { warehouseId: w.id, name: "Dầu", unit: "L", category: "Dầu", price: 30000 };
}
it("từ chối tồn đầu sai trước khi ghi DB", async () => {
  const data = await example();
  for (const stock of [0.0004, 1.0005, 1e11, -1, 0.1 + 0.2]) {
    await expect(createProduct({ ...data, stock })).rejects.toThrow("Tồn đầu");
  }
  for (const stock of [0.0004, 1.0005, 1e11, -1, null, true, "", "99999999999.9991"]) {
    const res = await POST(request({ ...data, stock }));
    expect(res.status).toBe(400);
  }
  expect(await db.select().from(products)).toHaveLength(0);
  expect(await db.select().from(inventoryTransactions)).toHaveLength(0);
});
it.each([0, 0.5, 2.755, "99999999999.999"])("lưu đúng tồn đầu %s", async (stock) => {
  const res = await POST(request({ ...(await example()), stock }));
  expect(res.status).toBe(201);
  expect((await db.select().from(products))[0].stock).toBe(Number(stock));
});
it("phiếu kho không nhận 0, Boolean hay số quá giới hạn", async () => {
  const p = await createProduct({ ...(await example()), stock: 0 });
  for (const quantity of [0, true, 1e11, 0.0004, "99999999999.9991"]) {
    expect((await postTransaction(request({ productId: p.id, type: "import", quantity }))).status).toBe(400);
  }
  expect(await db.select().from(inventoryTransactions)).toHaveLength(0);
  for (const [type, quantity] of [
    ["import", "2.755"],
    ["export", "0.5"],
  ]) {
    expect((await postTransaction(request({ productId: p.id, type, quantity }))).status).toBe(201);
  }
  expect((await db.select().from(products))[0].stock).toBe(2.255);
});
