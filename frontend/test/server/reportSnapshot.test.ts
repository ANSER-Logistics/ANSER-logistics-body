import { beforeEach, expect, it, vi } from "vitest";
vi.mock("@/server/db/client", () => import("@test/db"));
import { db, resetDb } from "@test/db";
import { warehouses } from "@/server/db/schema";
import { createProduct } from "@/server/store/products";
import { createInvoice } from "@/server/store/sales";
import { getReportSummary } from "@/server/reports";
import { listReceivables } from "@/server/store/receivables";

beforeEach(resetDb);
it("đọc cả báo cáo và công nợ qua transaction riêng cho mỗi lần tải", async () => {
  const [w] = await db.insert(warehouses).values({ name: "A" }).returning();
  const p = await createProduct({ warehouseId: w.id, name: "Dầu", price: 25000, unit: "L", stock: 10 });
  await createInvoice({
    customerName: "Lan",
    dueDate: new Date("2030-01-01"),
    items: [{ productId: p.id, quantity: 4 }],
  });
  // PGlite chỉ có một kết nối. Phát hiện truy vấn đi ra ngoài transaction trước khi nó chờ khoá.
  const outside = vi.spyOn(db, "select").mockImplementation(() => {
    throw new Error("Đọc ngoài transaction");
  });
  const transactions = vi.spyOn(db, "transaction");
  try {
    const report = await getReportSummary();
    expect(report.totalRevenue).toBe(100000);
    expect(report.byWarehouse).toMatchObject([{ totalRevenue: 100000 }]);
    const debt = await listReceivables();
    expect(debt.summary.all).toEqual({ count: 1, amount: 100000 });
    expect(debt.noDueDate.count).toBe(0);
    expect(transactions.mock.calls.map((call) => call[1]?.isolationLevel)).toEqual([
      "repeatable read",
      "repeatable read",
    ]);
  } finally {
    outside.mockRestore();
    transactions.mockRestore();
  }
});
