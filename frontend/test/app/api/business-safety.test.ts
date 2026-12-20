import { beforeEach, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
vi.mock("@/server/db/client", () => import("@test/db"));
vi.mock("@/server/session", () => ({
  requireAdminUser: async () => ({ user: { role: "admin" } }),
  requireSessionUser: async () => ({ user: { role: "admin" } }),
  requireAdmin: async () => ({ role: "admin" }),
}));
import { db, resetDb } from "@test/db";
import { customers, employees, inventoryTransactions, products, salesInvoices, warehouses } from "@/server/db/schema";
import { POST as sale } from "@/app/api/sales/invoices/route";
import { DELETE as removeCustomer, PATCH as editCustomer } from "@/app/api/customers/[id]/route";
import { PATCH as editProduct } from "@/app/api/products/[id]/route";
import { PATCH as editEmployee } from "@/app/api/employees/[id]/route";
import { listReceivables } from "@/server/store/receivables";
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
it("từ chối giá cũ và giữ tồn kho, chấp nhận giá vừa xác nhận", async () => {
  const { p } = await product();
  await db.update(products).set({ price: 15000 }).where(eq(products.id, p.id));
  const old = await sale(
    request({ customerName: "Lan", items: [{ productId: p.id, quantity: 2, expectedUnitPrice: 10000 }] }),
  );
  expect(old.status).toBe(409);
  expect(await db.select().from(salesInvoices)).toEqual([]);
  expect(await db.select().from(inventoryTransactions)).toEqual([]);
  expect((await db.select().from(products))[0].stock).toBe(10);
  const res = await sale(
    request({ customerName: "Lan", items: [{ productId: p.id, quantity: 2, expectedUnitPrice: 15000 }] }),
  );
  expect(res.status).toBe(201);
  expect((await res.json()).invoice.total).toBe(30000);
});
it("API yêu cầu giá đã xem", async () => {
  const { p } = await product();
  const res = await sale(request({ customerName: "Lan", items: [{ productId: p.id, quantity: 1 }] }));
  expect(res.status).toBe(400);
});
it.each([100000, -100000])("giữ khách có dư đầu kỳ %s", async (debt) => {
  const [c] = await db.insert(customers).values({ name: "Lan", openingDebt: debt }).returning();
  const res = await removeCustomer(request({}), ctx(c.id));
  expect(res.status).toBe(409);
  expect((await db.select().from(customers))[0].openingDebt).toBe(debt);
  if (debt > 0) expect((await listReceivables()).openingDebt.amount).toBe(debt);
});
it("khách không có dư đầu kỳ vẫn xoá được", async () => {
  const [c] = await db.insert(customers).values({ name: "Lan", openingDebt: 0 }).returning();
  expect((await removeCustomer(request({}), ctx(c.id))).status).toBe(204);
  expect(await db.select().from(customers)).toEqual([]);
});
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
it("lưu các trường được xoá trong form khách hàng và nhân viên", async () => {
  const [w] = await db.insert(warehouses).values({ name: "A" }).returning();
  const [c] = await db
    .insert(customers)
    .values({ name: "Lan", phone: "0901", address: "A", email: "a@a.invalid", note: "old" })
    .returning();
  const [e] = await db
    .insert(employees)
    .values({
      name: "Lan",
      warehouseId: w.id,
      phone: "0901",
      position: "Kho",
      note: "old",
      email: "a@a.invalid",
      hireDate: new Date("2020-01-01"),
    })
    .returning();
  expect(
    (await editCustomer(request({ name: "Lan", phone: null, address: null, email: null, note: null }), ctx(c.id)))
      .status,
  ).toBe(200);
  expect(
    (
      await editEmployee(
        request({
          name: "Lan",
          warehouseId: null,
          phone: null,
          position: null,
          note: null,
          email: null,
          hireDate: null,
        }),
        ctx(e.id),
      )
    ).status,
  ).toBe(200);
  expect((await db.select().from(customers))[0]).toMatchObject({ phone: null, address: null, email: null, note: null });
  expect((await db.select().from(employees))[0]).toMatchObject({
    warehouseId: null,
    phone: null,
    position: null,
    note: null,
    email: null,
    hireDate: null,
  });
});
