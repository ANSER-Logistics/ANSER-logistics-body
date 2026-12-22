import { beforeEach, it, expect, vi } from "vitest";
vi.mock("@/server/db/client", () => import("@test/db"));
vi.mock("@/server/session", () => ({
  requireSessionUser: vi.fn(),
  requireAdminUser: async () => ({ user: { role: "admin" } }),
}));
import { db, resetDb } from "@test/db";
import { salesInvoices } from "@/server/db/schema";
import { getInvoiceDetail } from "@/server/store/history";
import { addPayment, listReceivables } from "@/server/store/receivables";
import { GET, PATCH } from "@/app/api/sales/invoices/[id]/route";
beforeEach(resetDb);
it.each([
  ["2026-03-03", 400],
  ["2026-03-04", 200],
  ["2026-03-05", 200],
  [null, 200],
] as const)("hạn %s cho hoá đơn lập 00h15 ngày 4/3", async (dueDate, status) => {
  const [invoice] = await db
    .insert(salesInvoices)
    .values({
      customerName: "Lan",
      total: 100000,
      createdAt: new Date("2026-03-03T17:15Z"),
      dueDate: new Date("2026-03-07T17:00Z"),
    })
    .returning();
  const response = await PATCH(
    new Request("http://localhost", {
      method: "PATCH",
      body: JSON.stringify({ dueDate, expectedDueDate: "2026-03-08" }),
    }),
    { params: Promise.resolve({ id: invoice.id }) },
  );
  expect(response.status).toBe(status);
  const row = await getInvoiceDetail(invoice.id);
  expect(row?.invoice.dueDate).toEqual(
    status === 400 ? invoice.dueDate : dueDate ? new Date(dueDate + "T00:00+07:00") : null,
  );
});

import { requireSessionUser } from "@/server/session";
async function setup() {
  const [invoice] = await db
    .insert(salesInvoices)
    .values({ customerName: "Lan", total: 100000, createdAt: new Date("2026-03-04T01:00Z") })
    .returning();
  const ctx = { params: Promise.resolve({ id: invoice.id }) };
  const patch = async (dueDate: string | null, expectedDueDate?: string | null) =>
    PATCH(
      new Request("http://localhost", { method: "PATCH", body: JSON.stringify({ dueDate, expectedDueDate }) }),
      ctx,
    );
  return { invoice, patch, ctx };
}
it.each([null, "2026-03-18"])("tab cũ không thể lưu hạn %s", async (next) => {
  const { invoice, patch } = await setup();
  expect((await patch("2026-03-10", null)).status).toBe(200);
  expect((await patch("2026-03-15", "2026-03-10")).status).toBe(200);
  await addPayment({ invoiceId: invoice.id, amount: 40000, method: "cash", laAdmin: false });
  expect((await patch(next, "2026-03-10")).status).toBe(409);
  expect((await listReceivables()).items).toMatchObject([{ remaining: 60000, dueDate: "2026-03-15" }]);
  expect((await patch(null, "2026-03-15")).status).toBe(200);
  expect((await patch("2026-03-20", "2026-03-15")).status).toBe(409);
});
it("từ chối thiếu hạn đối chiếu hoặc ngày không tồn tại", async () => {
  const { patch } = await setup();
  expect((await patch("2026-03-15")).status).toBe(400);
  expect((await patch(null, "2026-02-30")).status).toBe(400);
});
it.each(["admin", "staff"])("chi tiết trả quyền sửa hạn cho %s", async (role) => {
  const { ctx } = await setup();
  vi.mocked(requireSessionUser).mockResolvedValueOnce({ user: { role } } as Awaited<
    ReturnType<typeof requireSessionUser>
  >);
  const r = await GET(new Request("http://localhost"), ctx);
  expect((await r.json()).canEditDueDate).toBe(role === "admin");
});
