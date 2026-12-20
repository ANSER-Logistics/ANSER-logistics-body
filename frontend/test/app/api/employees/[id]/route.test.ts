import { beforeEach, expect, it, vi } from "vitest";
vi.mock("@/server/db/client", () => import("@test/db"));
vi.mock("@/server/session", () => ({
  requireAdmin: async () => ({ role: "admin" }),
}));
import { db, resetDb } from "@test/db";
import { employees, warehouses } from "@/server/db/schema";
import { PATCH as editEmployee } from "@/app/api/employees/[id]/route";
beforeEach(resetDb);
const ctx = (id: string) => ({ params: Promise.resolve({ id }) });
const request = (body: unknown) => new Request("http://localhost", { method: "PATCH", body: JSON.stringify(body) });
it("xoá trường tuỳ chọn của nhân viên", async () => {
  const [w] = await db.insert(warehouses).values({ name: "A" }).returning();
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
  expect((await db.select().from(employees))[0]).toMatchObject({
    warehouseId: null,
    phone: null,
    position: null,
    note: null,
    email: null,
    hireDate: null,
  });
});
