import ExcelJS from "exceljs";
import { eq } from "drizzle-orm";
import { beforeEach, expect, it, vi } from "vitest";

vi.mock("@/server/db/client", () => import("@test/db"));
vi.mock("@/server/session", () => ({ requireAdminUser: async () => ({ user: { role: "admin" } }) }));

import { db, resetDb } from "@test/db";
import { POST } from "@/app/api/import/route";
import { customers, inventoryTransactions, products, suppliers, warehouses } from "@/server/db/schema";
import { createTransaction } from "@/server/store/inventory";

beforeEach(resetDb);

const header = ["Mã hàng", "Tên hàng", "Đơn vị tính chính", "Số lượng tồn", "Giá trị tồn"];
async function xlsx(...rows: ExcelJS.CellValue[][]) {
  const wb = new ExcelJS.Workbook();
  wb.addWorksheet("Test").addRows(rows);
  return new File([new Uint8Array(await wb.xlsx.writeBuffer())], "misa.xlsx");
}
async function post(file: File, warehouseId?: string, token?: string) {
  const form = new FormData();
  form.set("file", file);
  if (warehouseId) form.set("warehouseId", warehouseId);
  if (token !== undefined) {
    form.set("xacNhan", "1");
    if (token) form.set("dauXemTruoc", token);
  }
  return POST(new Request("http://localhost/api/import", { method: "POST", body: form }));
}

async function importFile(file: File, warehouseId?: string) {
  const preview = await (await post(file, warehouseId)).json();
  const res = await post(file, warehouseId, preview.dauXemTruoc);
  expect(res.status).toBe(200);
  return preview;
}

it("yêu cầu dấu xem trước và dữ liệu không đổi mới cho xác nhận", async () => {
  const [w] = await db.insert(warehouses).values({ name: "A" }).returning();
  const file = await xlsx(header, ["A", "Oil", "L", 10, 50000]);
  expect((await post(file, w.id, "")).status).toBe(400);
  expect(await db.select().from(products)).toEqual([]);
  await importFile(file, w.id);
  expect((await db.select().from(products))[0]).toMatchObject({ stock: 10 });
  expect(await db.select().from(inventoryTransactions)).toHaveLength(1);
});

it("tồn của hàng không đổi lúc xem trước bị xuất 2 lít trước khi xác nhận", async () => {
  const [w] = await db.insert(warehouses).values({ name: "A" }).returning();
  const row = ["A", "Oil", "L", 10, 50000];
  await importFile(await xlsx(header, row), w.id);
  const [p] = await db.select().from(products);
  const file = await xlsx(header, row, ["B", "Tea", "L", 1, 100]);
  const preview = await (await post(file, w.id)).json();
  expect(preview.tomTat).toMatchObject({ khongDoi: 1, themMoi: 1 });
  await createTransaction({ productId: p.id, type: "export", quantity: 2 });
  expect((await post(file, w.id, preview.dauXemTruoc)).status).toBe(409);
  expect(await db.select().from(products)).toMatchObject([{ stock: 8, code: "A" }]);
  expect((await db.select().from(inventoryTransactions)).map((t) => t.quantity).sort()).toEqual([-2, 10]);
  // Xem lại mới có thể duyệt thay đổi +2 và thêm B.
  await importFile(file, w.id);
  expect((await db.select().from(products).where(eq(products.code, "A")))[0].stock).toBe(10);
});

it("giữ dấu xem trước khi thứ tự mã trùng đổi nhưng kế hoạch vẫn như cũ", async () => {
  const [w] = await db.insert(warehouses).values({ name: "A" }).returning();
  const [first] = await db
    .insert(products)
    .values(
      ["VT001", "vt001"].map((code) => ({ code, name: code, warehouseId: w.id, unit: "L", price: 100, stock: 0 })),
    )
    .returning();
  const file = await xlsx(header, ["Vt001", "Oil", "L", 10, 50000], ["B", "Tea", "L", 1, 100]);
  const preview = await (await post(file, w.id)).json();
  expect(preview.tomTat).toMatchObject({ loi: 1, themMoi: 1 });
  await createTransaction({ productId: first.id, type: "import", quantity: 1 });
  const next = await (await post(file, w.id)).json();
  expect(next.loi[0].loi).toEqual([expect.stringContaining("(VT001, vt001)")]);
  expect(next.dauXemTruoc).toBe(preview.dauXemTruoc);
  expect((await post(file, w.id, preview.dauXemTruoc)).status).toBe(200);
  expect(await db.select().from(products).where(eq(products.code, "B"))).toHaveLength(1);
});

it.each(["oops", "-", "1,2,3", "12L", { error: "#N/A" } as const])(
  "báo lỗi ô tồn %j và giữ dữ liệu cũ",
  async (bad) => {
    const [w] = await db.insert(warehouses).values({ name: "A" }).returning();
    await importFile(await xlsx(header, ["A", "Oil", "L", 10, 50000]), w.id);
    const file = await xlsx(header, ["A", "Oil", "L", bad, 50000], ["B", "Tea", "L", 1, 100]);
    const preview = await importFile(file, w.id);
    expect(preview.tomTat).toMatchObject({ loi: 1, themMoi: 1 });
    expect(preview.loi[0]).toMatchObject({ dongExcel: 2, loi: [expect.stringContaining("Số lượng tồn")] });
    expect((await db.select().from(products).where(eq(products.code, "A")))[0]).toMatchObject({
      stock: 10,
      cost: 5000,
    });
    expect(await db.select().from(inventoryTransactions)).toHaveLength(2);
  },
);

it("báo lỗi giá trị tồn sai và giữ giá vốn", async () => {
  const [w] = await db.insert(warehouses).values({ name: "A" }).returning();
  await importFile(await xlsx(header, ["A", "Oil", "L", 10, 50000]), w.id);
  const preview = await importFile(await xlsx(header, ["A", "Oil", "L", 10, "oops"]), w.id);
  expect(preview.loi[0].loi).toEqual([expect.stringContaining("Giá trị tồn")]);
  expect((await db.select().from(products))[0]).toMatchObject({ stock: 10, cost: 5000 });
});

it.each([
  { cols: ["Mã khách hàng", "Tên khách hàng", "Công nợ"], table: customers },
  { cols: ["Mã nhà cung cấp", "Tên nhà cung cấp", "Công nợ"], table: suppliers },
])("báo lỗi công nợ và giữ dư đầu kỳ $cols", async ({ cols, table }) => {
  await importFile(await xlsx(cols, ["C1", "Lan", 100000]));
  for (const invalid of ["oops", "-"]) {
    const preview = await importFile(await xlsx(cols, ["C1", "Lan", invalid]));
    expect(preview.loi[0].loi).toEqual([expect.stringContaining("Công nợ")]);
    expect((await db.select().from(table))[0].openingDebt).toBe(100000);
  }
});
