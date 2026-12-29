import { beforeEach, expect, it, vi } from "vitest";
vi.mock("@/server/db/client", () => import("@test/db"));
vi.mock("@/server/session", () => ({
  requireSessionUser: async () => ({ user: { role: "admin" } }),
}));
import { db, resetDb } from "@test/db";
import { products, warehouses, inventoryTransactions } from "@/server/db/schema";
import { POST as postTransaction } from "@/app/api/inventory/transactions/route";
import { createProduct } from "@/server/store/products";

beforeEach(resetDb);
const request = (body: unknown) => new Request("http://localhost", { method: "POST", body: JSON.stringify(body) });
async function example() {
  const [w] = await db.insert(warehouses).values({ name: "Kho A" }).returning();
  return { warehouseId: w.id, name: "Dầu", unit: "L", category: "Dầu", price: 30000 };
}

it("phiếu kho không nhận 0, Boolean hay số quá giới hạn", async () => {
  const p = await createProduct({ ...(await example()), stock: 0 });
  for (const quantity of [0, true, 1e11, 0.0004, "99999999999.9991"]) {
    expect(
      (
        await postTransaction(
          request({ productId: p.id, expectedWarehouseId: p.warehouseId, type: "import", quantity }),
        )
      ).status,
    ).toBe(400);
  }
  expect(await db.select().from(inventoryTransactions)).toHaveLength(0);
});

it("nhập 2.7550 rồi xuất .5 và ghi đúng dấu trên sổ kho", async () => {
  const p = await createProduct({ ...(await example()), stock: 0 });
  for (const [type, quantity] of [
    ["import", "2.7550"],
    ["export", ".5"],
  ]) {
    expect(
      (await postTransaction(request({ productId: p.id, expectedWarehouseId: p.warehouseId, type, quantity }))).status,
    ).toBe(201);
  }
  const ledger = await db.select().from(inventoryTransactions);
  expect(ledger.map((entry) => entry.quantity).sort()).toEqual([-0.5, 2.755]);
  expect((await db.select().from(products))[0].stock).toBe(2.255);
});

it.each(["import", "export"])("không ghi %s nếu thiếu kho hoặc kho không khớp", async (type) => {
  const p = await createProduct({ ...(await example()), stock: 0 });
  const body = { productId: p.id, type, quantity: 1 };
  expect((await postTransaction(request(body))).status).toBe(400);
  expect((await postTransaction(request({ ...body, expectedWarehouseId: crypto.randomUUID() }))).status).toBe(409);
  expect(await db.select().from(inventoryTransactions)).toHaveLength(0);
});
