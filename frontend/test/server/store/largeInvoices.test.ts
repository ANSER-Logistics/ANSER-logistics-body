import { beforeEach, expect, it, vi } from "vitest";

vi.mock("@/server/db/client", () => import("@test/db"));

import { db, resetDb } from "@test/db";
import { customers, inventoryTransactions, products, warehouses } from "@/server/db/schema";
import { getReportSummary, getSalesReportForPeriod } from "@/server/reports";
import { listCustomers } from "@/server/store/customers";
import { addPayment } from "@/server/store/receivables";
import { createInvoice, getInvoiceById } from "@/server/store/sales";

beforeEach(resetDb);

it("lưu, thu và báo cáo hoá đơn vượt trần integer (#78)", async () => {
  const [kho] = await db.insert(warehouses).values({ name: "Kho A" }).returning();
  const [khach] = await db.insert(customers).values({ name: "Khách mẫu" }).returning();
  const [sp] = await db
    .insert(products)
    .values({
      code: "DN",
      name: "Dầu",
      warehouseId: kho.id,
      stock: 5000,
      price: 500_000,
    })
    .returning();
  await db.insert(inventoryTransactions).values({ productId: sp.id, type: "import", quantity: 5000 });
  const invoice = await createInvoice({
    customerId: khach.id,
    customerName: khach.name,
    items: [{ productId: sp.id, quantity: 5000 }],
  });
  const total = 2_500_000_000;
  expect(invoice.total).toBe(total);
  expect((await getInvoiceById(invoice.id))?.items[0]).toMatchObject({ lineTotal: total, unitCost: null });
  const paid = await addPayment({ invoiceId: invoice.id, amount: total, method: "bank_transfer", laAdmin: false });
  expect(paid).toMatchObject({ payment: { amount: total }, remaining: 0 });
  expect((await listCustomers())[0].totalSpent).toBe(total);
  const report = await getReportSummary();
  expect(report.totalRevenue).toBe(total);
  expect(report.revenueByCategory[0].revenue).toBe(total);
  expect((await getSalesReportForPeriod("week")).topProducts[0].revenue).toBe(total);
});
