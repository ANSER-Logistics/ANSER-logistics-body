import { vi, it, expect } from "vitest";
import ExcelJS from "exceljs";
import { eq } from "drizzle-orm";
import { products, warehouses, salesInvoices } from "@/server/db/schema";
vi.mock("@/server/db/client", () => import("@test/postgresLocks"));
vi.mock("@/server/session", () => {
  const session = async () => ({ user: { role: "admin" } });
  return { requireSessionUser: session, requireAdminUser: session, getSessionUser: async () => ({ role: "admin" }) };
});
it.skipIf(!process.env.BODY_PG_TEST_DB).each(["sales", "excel", "mixed"])(
  "hai giao dịch đảo thứ tự sản phẩm: %s",
  async (mode) => {
    const { db, contend } = await import("@test/postgresLocks");
    const { createProduct } = await import("@/server/store/products");
    const { POST: sell } = await import("@/app/api/sales/invoices/route");
    const { POST: upload } = await import("@/app/api/import/route");
    const { GET: check } = await import("@/app/api/inventory/reconcile/route");
    const [w] = await db.insert(warehouses).values({ name: crypto.randomUUID() }).returning();
    const create = (name: string) =>
      createProduct({ name, warehouseId: w.id, price: 20000, stock: 10, unit: "L", cost: 10000 });
    const [a, b] = [await create("A"), await create("B")].sort((x, y) => (x.id < y.id ? -1 : 1));
    type Item = typeof a;
    function sale(items: Item[]) {
      return () =>
        sell(
          new Request("http://localhost", {
            method: "POST",
            body: JSON.stringify({ customerName: "Lan", items: items.map((p) => ({ productId: p.id, quantity: 1 })) }),
          }),
        );
    }
    async function excel(items: Item[], qty: number) {
      const wb = new ExcelJS.Workbook();
      wb.addWorksheet("Test").addRows([
        ["Mã hàng", "Tên hàng", "Đơn vị tính chính", "Số lượng tồn", "Giá trị tồn"],
        ...items.map((p) => [p.code, p.name, "L", qty, qty * 10000]),
      ]);
      const file = new File([new Uint8Array(await wb.xlsx.writeBuffer())], "misa.xlsx");
      function send(token?: string) {
        const form = new FormData();
        form.set("file", file);
        form.set("warehouseId", w.id);
        if (token) {
          form.set("xacNhan", "1");
          form.set("dauXemTruoc", token);
        }
        return upload(new Request("http://localhost", { method: "POST", body: form }));
      }
      const preview = await send();
      expect(preview.status).toBe(200);
      const { dauXemTruoc } = await preview.json();
      expect(dauXemTruoc).toBeTruthy();
      return () => send(dauXemTruoc);
    }
    // Đơn đầu xếp B trước A. Giữ B để kiểm tra đơn thứ hai chờ thay vì khoá chéo.
    const first = mode === "excel" ? await excel([b, a], 13) : sale([b, a]);
    const second = mode === "sales" ? sale([a, b]) : await excel([a, b], 16);
    const [one, two] = await contend(b.id, first, second);
    expect(one.status).toBe(mode === "excel" ? 200 : 201);
    expect(two.status).toBe(mode === "sales" ? 201 : 409);
    if (two.status === 409) expect((await two.json()).message).toContain("xem trước");
    const qty = mode === "excel" ? 13 : mode === "sales" ? 8 : 9;
    const rows = await db.select().from(products).where(eq(products.warehouseId, w.id));
    expect(rows.map((p) => p.stock)).toEqual([qty, qty]);
    const invoices = await db.select().from(salesInvoices).where(eq(salesInvoices.warehouseId, w.id));
    expect(invoices.map((i) => i.total)).toEqual(mode === "sales" ? [40000, 40000] : mode === "mixed" ? [40000] : []);
    const result = await check(new Request("http://localhost/api/inventory/reconcile?warehouseId=" + w.id));
    expect(await result.json()).toMatchObject({ totalProductsChecked: 2, mismatchCount: 0 });
  },
);
