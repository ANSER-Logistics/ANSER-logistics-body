import { beforeEach, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
vi.mock("@/server/db/client", () => import("@test/db"));
vi.mock("@/server/session", () => ({
  requireAdminUser: async () => ({ user: { role: "admin" } }),
  requireSessionUser: async () => ({ user: { role: "admin" } }),
}));
import { db, resetDb } from "@test/db";
import { companySettings, products, warehouses, salesInvoices, salesInvoiceItems } from "@/server/db/schema";
import { getCompanySettings } from "@/server/store/settings";
import { PATCH as settingsPatch } from "@/app/api/settings/company/route";
import { getReportSummary } from "@/server/reports";
import { searchInvoices } from "@/server/store/history";
beforeEach(resetDb);
it("hai lần đọc cài đặt đồng thời chỉ tạo một dòng", async () => {
  const [a, b] = await Promise.all([getCompanySettings(), getCompanySettings()]);
  expect(a.id).toBe(b.id);
  expect(await db.select().from(companySettings)).toHaveLength(1);
});
it("từ chối USD và sửa lựa chọn USD cũ thành VND", async () => {
  const [old] = await db.insert(companySettings).values({ name: "A", currency: "USD" }).returning();
  const res = await settingsPatch(
    new Request("http://localhost", { method: "PATCH", body: JSON.stringify({ currency: "USD" }) }),
  );
  expect(res.status).toBe(400);
  expect((await getCompanySettings()).currency).toBe("VND");
  expect((await db.select().from(companySettings).where(eq(companySettings.id, old.id)))[0].currency).toBe("VND");
});
async function invoice(legacy: boolean) {
  const [w] = await db.insert(warehouses).values({ name: "A" }).returning();
  const [p] = await db.insert(products).values({ name: "Oil", code: "A", warehouseId: w.id, price: 10000 }).returning();
  const [h] = await db
    .insert(salesInvoices)
    .values({ customerName: "Lan", warehouseId: legacy ? null : w.id, total: 10000 })
    .returning();
  await db
    .insert(salesInvoiceItems)
    .values({ invoiceId: h.id, productId: p.id, productName: p.name, quantity: 1, unitPrice: 10000, lineTotal: 10000 });
  return { w, p, h };
}
it("hoá đơn gần đây giữ sau khi xoá sản phẩm", async () => {
  const { p } = await invoice(false);
  await db.delete(products).where(eq(products.id, p.id));
  const report = await getReportSummary();
  expect(report.totalRevenue).toBe(10000);
  expect(report.recentInvoices).toMatchObject([{ customerName: "Lan", total: 10000 }]);
});
it("hoá đơn cũ có doanh thu trong cả báo cáo và lịch sử kho", async () => {
  const { w } = await invoice(true);
  expect((await getReportSummary()).byWarehouse[0].totalRevenue).toBe(10000);
  expect((await searchInvoices({ warehouseIds: [w.id], trang: 1, moiTrang: 10 })).sum).toBe(10000);
});
it("hoá đơn đã chụp kho không chạy theo sản phẩm khi chuyển kho", async () => {
  const { w, p } = await invoice(false);
  const [b] = await db.insert(warehouses).values({ name: "B" }).returning();
  await db.update(products).set({ warehouseId: b.id }).where(eq(products.id, p.id));
  expect((await searchInvoices({ warehouseIds: [w.id], trang: 1, moiTrang: 10 })).total).toBe(1);
  expect((await searchInvoices({ warehouseIds: [b.id], trang: 1, moiTrang: 10 })).total).toBe(0);
});
