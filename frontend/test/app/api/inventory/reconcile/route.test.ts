import { it, expect, vi } from "vitest";
import { eq } from "drizzle-orm";
vi.mock("@/server/db/client", () => import("@test/db"));
vi.mock("@/server/session", () => ({ getSessionUser: async () => ({ role: "admin" }) }));
import { db, resetDb } from "@test/db";
import { products, warehouses, inventoryTransactions } from "@/server/db/schema";
import { createProduct } from "@/server/store/products";
import { GET } from "@/app/api/inventory/reconcile/route";
it("đối soát cả hai chiều đến 0,001 ở các mức tồn khác nhau", async () => {
  await resetDb();
  const [w] = await db.insert(warehouses).values({ name: "A" }).returning();
  const p = await createProduct({
    name: "A",
    categoryId: null,
    warehouseId: w.id,
    price: 100,
    unit: "L",
    stock: 0,
    cost: null,
  });
  const check = async () =>
    (await GET(new Request("http://localhost/api/inventory/reconcile?productId=" + p.id))).json();
  for (const [ledger, balance] of [
    [1, 1],
    [1, 1.002],
    [0, 0.001],
    [1, 1.001],
    [0.1, 0.101],
    [1, 0.999],
    [0.101, 0.1],
  ]) {
    await db.delete(inventoryTransactions);
    if (ledger)
      await db
        .insert(inventoryTransactions)
        .values({ productId: p.id, warehouseId: w.id, type: "import", quantity: ledger });
    await db.update(products).set({ stock: balance }).where(eq(products.id, p.id));
    const r = await check();

    expect(r.totalProductsChecked).toBe(1);
    expect.soft(r.mismatchCount).toBe(ledger === balance ? 0 : 1);
    if (r.mismatchCount)
      expect.soft(r.mismatches[0].diff).toBe((Math.round(balance * 1000) - Math.round(ledger * 1000)) / 1000);
  }
});
