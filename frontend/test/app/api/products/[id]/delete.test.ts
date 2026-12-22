import { beforeEach, expect, it, vi } from "vitest";

const session = vi.hoisted(() => ({ admin: true }));
vi.mock("@/server/db/client", () => import("@test/db"));
vi.mock("@/server/session", () => ({
  requireAdminUser: async () =>
    session.admin
      ? { user: { role: "admin" } }
      : { response: Response.json({ message: "Không có quyền truy cập." }, { status: 403 }) },
}));

import { db, resetDb } from "@test/db";
import { inventoryTransactions, products, warehouses } from "@/server/db/schema";
import { createProduct } from "@/server/store/products";
import { DELETE } from "@/app/api/products/[id]/route";

beforeEach(async () => {
  session.admin = true;
  await resetDb();
});

async function product(stock = 0) {
  const [warehouse] = await db.insert(warehouses).values({ name: "Kho A" }).returning();
  return createProduct({ warehouseId: warehouse.id, name: "Dầu", unit: "L", stock, price: 30000 });
}

const remove = (id: string) =>
  DELETE(new Request("http://localhost", { method: "DELETE" }), { params: Promise.resolve({ id }) });

it("chặn xoá khi có phiếu kho và giữ nguyên sản phẩm cùng phiếu", async () => {
  const created = await product(10);
  const before = await db.select().from(inventoryTransactions);

  const response = await remove(created.id);

  expect(response.status).toBe(409);
  expect(await response.json()).toEqual({
    message: "Không xoá được vì sản phẩm đã có phiếu kho. Xoá sẽ làm mất lịch sử nhập xuất.",
  });
  expect(await db.select().from(products)).toHaveLength(1);
  expect(await db.select().from(inventoryTransactions)).toEqual(before);
});

it("cho phép xoá sản phẩm chưa có phiếu kho", async () => {
  const created = await product();

  const response = await remove(created.id);

  expect(response.status).toBe(204);
  expect(await db.select().from(products)).toHaveLength(0);
  expect(await db.select().from(inventoryTransactions)).toHaveLength(0);
});

it("vẫn từ chối xoá khi người gọi không phải quản trị viên", async () => {
  const created = await product(10);
  session.admin = false;

  const response = await remove(created.id);

  expect(response.status).toBe(403);
  expect(await db.select().from(products)).toHaveLength(1);
  expect(await db.select().from(inventoryTransactions)).toHaveLength(1);
});
