import { beforeEach, afterEach, it, expect, vi } from "vitest";

vi.mock("@/server/db/client", () => import("@test/db"));
import { client, db, resetDb } from "@test/db";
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

it("tách mã dù cùng tên và đơn vị, giữ phần lẻ", async () => {
  await add("2026-01-20T10:00", "Dầu", "lít", 10.5, 10000, "A");
  await add("2026-01-20T12:00", "Dầu", "phuy", 2, 500000, "B");
  await add("2026-01-20T12:00", "Dầu", "lít", 1, 10000, "C");
  await add("2026-01-19T12:00", "Dầu", "lít", 1, 5000000, "D");
  at("2026-01-20T20:00");
  expect(await report("day")).toMatchObject({
    totalOrders: 3,
    totalRevenue: 1115000,
    topProducts: [
      { unit: "phuy", qtySold: 2 },
      { unit: "lít", qtySold: 10.5 },
      { unit: "lít", qtySold: 1 },
    ],
  });
});
it("giữ đơn vị trên hoá đơn sau khi xoá sản phẩm", async () => {
  await add("2026-01-20T10:00", "Dầu", "lít", 10, 10000, "A");
  await add("2026-01-20T12:00", "Dầu", "phuy", 2, 500000, "B");
  await db.delete(products);
  at("2026-01-20T20:00");
  expect((await report("week")).topProducts).toMatchObject([
    { productId: null, unit: "phuy", qtySold: 2 },
    { productId: null, unit: "lít", qtySold: 10 },
  ]);
});
it("tính được 65.536 đơn mà không truyền từng ID vào SQL", async () => {
  await client.exec(
    "insert into sales_invoices(customer_name,total,created_at) select 'Lan',10000,'2026-01-20 10:00:00+07' from generate_series(1,65536);insert into sales_invoice_items(invoice_id,product_name,quantity,unit_price,line_total) select id,'Dầu',1,10000,10000 from sales_invoices",
  );
  at("2026-01-20T20:00");
  expect(await report("week")).toMatchObject({
    totalOrders: 65536,
    totalRevenue: 655360000,
    topProducts: [{ qtySold: 65536, revenue: 655360000 }],
  });
}, 60000);
