import { beforeEach, expect, it, vi } from "vitest";
vi.mock("@/server/db/client", () => import("@test/db"));
vi.mock("@/server/session", () => ({ requireSessionUser: async () => ({ user: { role: "admin" } }) }));
import { db, resetDb } from "@test/db";
import { inventoryTransactions, products, warehouses } from "@/server/db/schema";
import { createTransaction, InvalidTransactionError } from "@/server/store/inventory";
import { POST } from "@/app/api/inventory/transactions/route";

beforeEach(resetDb);
async function setup() {
  const [warehouse] = await db.insert(warehouses).values({ name: "Kho A" }).returning();
  const [p] = await db
    .insert(products)
    .values({ code: "A", name: "Dầu", warehouseId: warehouse.id, stock: 0, price: 30000 })
    .returning();
  await createTransaction({
    productId: p.id,
    expectedWarehouseId: p.warehouseId,
    type: "import",
    quantity: 10,
    unitCost: 10000,
  });
  return { productId: p.id, expectedWarehouseId: p.warehouseId };
}

it.each(["import", "export"] as const)("từ chối %s quá 3 chữ số lẻ ở store và API", async (type) => {
  const { productId, expectedWarehouseId } = await setup();
  for (const quantity of [0.0005, 0.0005, 1.0001]) {
    const data = { productId, expectedWarehouseId, type, quantity };
    await expect(createTransaction(data)).rejects.toBeInstanceOf(InvalidTransactionError);
    const res = await POST(
      new Request("http://localhost/api/inventory/transactions", { method: "POST", body: JSON.stringify(data) }),
    );
    expect(res.status).toBe(400);
  }
  expect(await db.select().from(products)).toMatchObject([{ stock: 10, cost: 10000 }]);
  expect(await db.select().from(inventoryTransactions)).toMatchObject([{ quantity: 10 }]);
});

it("xuất đúng 0,001 lít và giữ sổ khớp tồn", async () => {
  const { productId, expectedWarehouseId } = await setup();
  await createTransaction({ productId, expectedWarehouseId, type: "export", quantity: 0.001 });
  expect(await db.select().from(products)).toMatchObject([{ stock: 9.999 }]);
  const rows = await db.select().from(inventoryTransactions);
  expect(rows.map((r) => r.quantity).sort()).toEqual([-0.001, 10]);
});

it("lưu giá vốn 10.001 đồng khi nhập hai lô 0,1 lít", async () => {
  const { productId, expectedWarehouseId } = await setup();
  await createTransaction({ productId, expectedWarehouseId, type: "export", quantity: 10 });
  await createTransaction({ productId, expectedWarehouseId, type: "import", quantity: 0.1, unitCost: 10000 });
  await createTransaction({ productId, expectedWarehouseId, type: "import", quantity: 0.1, unitCost: 10001 });
  expect(await db.select().from(products)).toMatchObject([{ stock: 0.2, cost: 10001 }]);
});
