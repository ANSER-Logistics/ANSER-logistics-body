import { beforeEach, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
vi.mock("@/server/db/client", () => import("@test/db"));
vi.mock("@/server/session", () => ({
  requireAdminUser: async () => ({ user: { role: "admin" } }),
}));
import { db, resetDb } from "@test/db";
import { inventoryTransactions, products, warehouses } from "@/server/db/schema";
import { PATCH as editProduct } from "@/app/api/products/[id]/route";
beforeEach(resetDb);
const ctx = (id: string) => ({ params: Promise.resolve({ id }) });
const request = (body: unknown) => new Request("http://localhost", { method: "PATCH", body: JSON.stringify(body) });
async function product(stock = 10) {
  const [w] = await db.insert(warehouses).values({ name: "A" }).returning();
  const [p] = await db
    .insert(products)
    .values({ name: "Oil", code: "A", warehouseId: w.id, unit: "L", stock, price: 10000 })
    .returning();
  return { w, p };
}
it("chặn đổi đơn vị khi còn tồn hoặc khi có phiếu cũ", async () => {
  const { p, w } = await product();
  expect((await editProduct(request({ unit: "Phuy" }), ctx(p.id))).status).toBe(409);
  await db.update(products).set({ stock: 0 }).where(eq(products.id, p.id));
  await db.insert(inventoryTransactions).values({ productId: p.id, warehouseId: w.id, type: "import", quantity: 1 });
  expect((await editProduct(request({ unit: "Phuy" }), ctx(p.id))).status).toBe(409);
  expect((await db.select().from(products))[0].unit).toBe("L");
});
it("mặt hàng chưa có tồn và chứng từ đổi đơn vị được", async () => {
  const { p } = await product(0);
  expect((await editProduct(request({ unit: "Phuy" }), ctx(p.id))).status).toBe(200);
  expect((await db.select().from(products))[0].unit).toBe("Phuy");
});

it("cho sửa giá khi giữ nguyên đơn vị và còn tồn lẻ", async () => {
  const { p } = await product(0.5);
  expect((await editProduct(request({ unit: "L", price: 15000 }), ctx(p.id))).status).toBe(200);
  expect((await db.select().from(products))[0]).toMatchObject({ unit: "L", stock: 0.5, price: 15000 });
});
