import { beforeEach, afterEach, it, expect, vi } from "vitest";

vi.mock("@/server/db/client", () => import("@test/db"));
import { db, resetDb } from "@test/db";
import { products, warehouses, salesInvoices, salesInvoiceItems } from "@/server/db/schema";
import { getSalesReportForPeriod as report } from "@/server/reports";
beforeEach(resetDb);
afterEach(() => {
  vi.useRealTimers();
});
async function add(date: string, name: string, unit: string, quantity: number, price: number, wh: string) {
  const [w] = await db.insert(warehouses).values({ name: wh }).returning();
  const [p] = await db.insert(products).values({ warehouseId: w.id, code: wh, name, unit, price }).returning();
  const [inv] = await db
    .insert(salesInvoices)
    .values({ createdAt: new Date(date + "+07:00"), customerName: "Lan", total: quantity * price, warehouseId: w.id })
    .returning();
  await db.insert(salesInvoiceItems).values({
    invoiceId: inv.id,
    productId: p.id,
    productName: name,
    unit,
    quantity,
    unitPrice: price,
    lineTotal: quantity * price,
  });
}
function at(date: string) {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(date + "+07:00"));
}

it("mỗi đơn chỉ xuất hiện một lần qua hai tháng dài ngắn khác nhau", async () => {
  await add("2026-01-02T10:00", "A", "lít", 1, 10000, "KA");
  await add("2026-02-01T12:00", "B", "lít", 1, 30000, "KB");
  at("2026-02-01T20:00");
  expect(await report("month")).toMatchObject({
    totalOrders: 1,
    totalRevenue: 10000,
    topProducts: [{ productName: "A" }],
  });
  vi.setSystemTime(new Date("2026-03-01T20:00+07:00"));
  expect(await report("month")).toMatchObject({
    totalOrders: 1,
    totalRevenue: 30000,
    topProducts: [{ productName: "B" }],
  });
});
it.each([
  ["2024-02-01", "2024-02-29", "2024-03-01", "Tháng 02/2024"],
  ["2025-12-01", "2025-12-31", "2026-01-01", "Tháng 12/2025"],
])("tính từ 0h %s đến hết %s", async (start, end, next, periodLabel) => {
  await add(start + "T00:00", "A", "lít", 1, 10000, "KA");
  await add(end + "T23:59:59.999", "B", "lít", 1, 20000, "KB");
  await add(next + "T00:00", "C", "lít", 1, 40000, "KC");
  at(next + "T00:01");
  expect(await report("month")).toMatchObject({ periodLabel, totalOrders: 2, totalRevenue: 30000 });
});
