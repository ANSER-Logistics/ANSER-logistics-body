import { beforeEach, expect, it, vi } from "vitest";
vi.mock("@/server/db/client", () => import("@test/db"));
vi.mock("@/server/session", () => ({
  requireAdminUser: async () => ({ user: { role: "admin" } }),
}));
import { db, resetDb } from "@test/db";
import { customers } from "@/server/db/schema";
import { DELETE as removeCustomer, PATCH as editCustomer } from "@/app/api/customers/[id]/route";
import { listReceivables } from "@/server/store/receivables";
beforeEach(resetDb);
const ctx = (id: string) => ({ params: Promise.resolve({ id }) });
const request = (body: unknown) => new Request("http://localhost", { method: "PATCH", body: JSON.stringify(body) });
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
it("xoá trường tuỳ chọn của khách hàng", async () => {
  const [c] = await db
    .insert(customers)
    .values({ name: "Lan", phone: "0901", address: "A", email: "a@a.invalid", note: "old" })
    .returning();
  expect(
    (await editCustomer(request({ name: "Lan", phone: null, address: null, email: null, note: null }), ctx(c.id)))
      .status,
  ).toBe(200);
  expect((await db.select().from(customers))[0]).toMatchObject({ phone: null, address: null, email: null, note: null });
});
