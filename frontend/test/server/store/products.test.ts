import { beforeEach, expect, it, vi } from "vitest";
vi.mock("@/server/db/client", () => import("@test/db"));
vi.mock("@/server/session", () => ({ getSessionUser: async () => ({ role: "admin" }) }));
import { db, resetDb } from "@test/db";
import { inventoryTransactions, products, warehouses } from "@/server/db/schema";
import { createProduct } from "@/server/store/products";
import { GET as reconcile } from "@/app/api/inventory/reconcile/route";

beforeEach(resetDb);

async function input(stock: number) {
  const [warehouse] = await db.insert(warehouses).values({ name: "Kho A" }).returning();
  return { warehouseId: warehouse.id, name: "Dầu", unit: "L", stock, price: 30000 };
}

it.each([
  [10, 10000],
  [2.755, null],
  [1, 0],
] as const)("ghi đúng tồn đầu %s và giá vốn %s", async (stock, cost) => {
  const product = await createProduct({ ...(await input(stock)), cost });
  expect(await db.select().from(inventoryTransactions)).toMatchObject([
    {
      productId: product.id,
      warehouseId: product.warehouseId,
      quantity: stock,
      unitCost: cost,
      type: "adjustment",
    },
  ]);
  const res = await reconcile(new Request("http://localhost/api/inventory/reconcile"));
  expect(await res.json()).toMatchObject({ totalProductsChecked: 1, mismatchCount: 0 });
});

it("không ghi phiếu khi tồn đầu bằng 0", async () => {
  await createProduct(await input(0));
  expect(await db.select().from(inventoryTransactions)).toHaveLength(0);
});

it("không lưu sản phẩm nếu ghi sổ thất bại do nhân viên không tồn tại", async () => {
  const data = { ...(await input(10)), employeeId: crypto.randomUUID() };
  await expect(createProduct(data)).rejects.toThrow();
  expect(await db.select().from(products)).toHaveLength(0);
});

it("từ chối tồn đầu sai trước khi ghi sản phẩm và sổ kho", async () => {
  const data = await input(0);
  for (const stock of [0.0004, 1.0005, 1e11, -1, 0.1 + 0.2]) {
    await expect(createProduct({ ...data, stock })).rejects.toThrow("Tồn đầu");
  }
  expect(await db.select().from(products)).toHaveLength(0);
  expect(await db.select().from(inventoryTransactions)).toHaveLength(0);
});
