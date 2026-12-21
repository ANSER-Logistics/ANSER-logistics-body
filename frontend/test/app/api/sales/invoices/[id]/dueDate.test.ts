import { beforeEach, it, expect, vi } from "vitest";
vi.mock("@/server/db/client", () => import("@test/db"));
vi.mock("@/server/session", () => ({ requireAdminUser: async () => ({ user: { role: "admin" } }) }));
import { db, resetDb } from "@test/db";
import { salesInvoices } from "@/server/db/schema";
import { getInvoiceDetail } from "@/server/store/history";
import { PATCH } from "@/app/api/sales/invoices/[id]/route";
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
    new Request("http://localhost", { method: "PATCH", body: JSON.stringify({ dueDate }) }),
    { params: Promise.resolve({ id: invoice.id }) },
  );
  expect(response.status).toBe(status);
  const row = await getInvoiceDetail(invoice.id);
  expect(row?.invoice.dueDate).toEqual(
    status === 400 ? invoice.dueDate : dueDate ? new Date(dueDate + "T00:00+07:00") : null,
  );
});
