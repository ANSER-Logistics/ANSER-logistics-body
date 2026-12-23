import { it, vi, expect, beforeEach } from "vitest";
vi.mock("@/server/db/client", () => import("@test/db"));
const actor = vi.hoisted(() => ({ employeeId: "", role: "admin" }));
vi.mock("@/server/session", () => ({
  requireAdmin: async () => actor,
  requireSessionUser: async () => ({ user: actor }),
  requireAdminUser: async () => ({ user: actor }),
}));
import { db, resetDb } from "@test/db";
import { warehouses, products, inventoryTransactions as tx } from "@/server/db/schema";
import { createEmployee, listEmployees } from "@/server/store/employees";
import { createProduct } from "@/server/store/products";
import { DELETE as remove } from "@/app/api/employees/[id]/route";
import { POST as stock } from "@/app/api/inventory/transactions/route";
import { POST as sale } from "@/app/api/sales/invoices/route";
beforeEach(async () => {
  actor.employeeId = "";
  await resetDb();
});
const req = (body: unknown) => new Request("http://localhost/api/test", { method: "POST", body: JSON.stringify(body) });
const del = (id: string) =>
  remove(new Request("http://localhost/api/employees/" + id, { method: "DELETE" }), {
    params: Promise.resolve({ id }),
  });
it("xoá được hồ sơ chưa ghi phiếu", async () => {
  const emp = await createEmployee({ name: "Mai" });
  expect((await del(emp.id)).status).toBe(204);
  expect(await listEmployees()).toHaveLength(0);
});
it("giữ người lập phiếu nhập và phiếu xuất bán khi xoá nhân viên", async () => {
  const emp = await createEmployee({ name: "Mai" });
  actor.employeeId = emp.id;
  const [w] = await db.insert(warehouses).values({ name: "A" }).returning();
  const p = await createProduct({
    name: "Oil",
    unit: "L",
    categoryId: null,
    warehouseId: w.id,
    stock: 0,
    price: 25000,
    cost: null,
  });
  expect(
    (
      await stock(
        req({ type: "import", productId: p.id, expectedWarehouseId: p.warehouseId, quantity: 10, unitCost: 20000 }),
      )
    ).status,
  ).toBe(201);
  expect((await sale(req({ customerName: "Lan", items: [{ productId: p.id, quantity: 2 }] }))).status).toBe(201);
  const before = await db.select().from(tx);
  expect(before.map((t) => t.employeeId)).toEqual([emp.id, emp.id]);
  actor.employeeId = "";
  const res = await del(emp.id);
  const after = await db.select().from(tx);
  expect(res.status).toBe(409);
  expect(await res.json()).toMatchObject({ message: expect.stringContaining("phiếu kho") });
  expect(await listEmployees()).toHaveLength(1);
  expect(after).toHaveLength(2);
  expect((await db.select().from(products))[0].stock).toBe(8);
  expect(after.map((t) => t.employeeId)).toEqual([emp.id, emp.id]);
});
