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
async function post(file: File, warehouseId?: string, token?: string, approved?: string) {
  const form = new FormData();
  form.set("file", file);
  if (approved) form.append("xacNhanKho", approved);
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
  await createTransaction({ productId: p.id, expectedWarehouseId: p.warehouseId, type: "export", quantity: 2 });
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
  await createTransaction({ productId: first.id, expectedWarehouseId: first.warehouseId, type: "import", quantity: 1 });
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

async function wh() {
  return db
    .insert(warehouses)
    .values([{ name: "A" }, { name: "B" }])
    .returning();
}
it("chọn B phải duyệt riêng kho A trước khi ghi cả file", async () => {
  const [a, b] = await wh();
  await importFile(await xlsx(header, ["X", "Oil", "L", 10, 50000]), a.id);
  const f = await xlsx(header, ["X", "Oil", "L", 4, 20000], ["Y", "Oil 2", "L", 2, 10000]);
  const preview = await (await post(f, b.id)).json();
  expect(preview.capNhat[0].kho).toEqual({ id: a.id, ten: "A" });
  expect(preview.khoCapNhat).toEqual([{ id: a.id, ten: "A", soDong: 1 }]);
  expect((await post(f, b.id, preview.dauXemTruoc)).status).toBe(400);
  expect((await post(f, b.id, preview.dauXemTruoc, b.id)).status).toBe(400);
  expect(await db.select().from(products)).toMatchObject([{ stock: 10 }]);
  expect(await db.select().from(inventoryTransactions)).toHaveLength(1);
  expect((await post(f, b.id, preview.dauXemTruoc, a.id)).status).toBe(200);
  const rows = await db.select().from(products);
  expect(rows.find((r) => r.code === "X")).toMatchObject({ stock: 4, warehouseId: a.id });
  expect(rows.find((r) => r.code === "Y")).toMatchObject({ stock: 2, warehouseId: b.id });
  expect(await db.select().from(inventoryTransactions)).toContainEqual(
    expect.objectContaining({ warehouseId: a.id, quantity: -6 }),
  );
});
it("mẫu số 000 giữ mã 001 khác mã 1", async () => {
  const [a] = await wh();
  await importFile(await xlsx(header, ["001", "Oil", "L", 10, 50000], ["1", "Water", "L", 3, 3000]), a.id);
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("MISA");
  ws.addRows([header, [1, "Oil", "L", 8, 40000]]);
  ws.getCell("A2").numFmt = "000";
  await importFile(new File([new Uint8Array(await wb.xlsx.writeBuffer())], "misa.xlsx"), a.id);
  const rows = await db.select().from(products);
  expect(rows.find((r) => r.code === "1")).toMatchObject({ name: "Water", stock: 3 });
  expect(rows.find((r) => r.code === "001")?.stock).toBe(8);
});
it("không bỏ sót kho khác sau 50 dòng xem trước", async () => {
  const [a, b] = await wh();
  const rows = Array.from({ length: 50 }, (_, i) => ["X" + i, "Oil", "L", 1, 500]);
  await importFile(await xlsx(header, ...rows), b.id);
  await importFile(await xlsx(header, ["Y", "Oil", "L", 1, 500]), a.id);
  const f = await xlsx(header, ...[...rows, ["Y"]].map(([code]) => [code, "Oil", "L", 2, 1000]));
  const preview = await (await post(f, b.id)).json();
  expect(preview.capNhat).toHaveLength(50);
  expect(preview.khoCapNhat).toContainEqual({ id: a.id, ten: "A", soDong: 1 });
  expect((await post(f, b.id, preview.dauXemTruoc)).status).toBe(400);
});
it("kho đổi sau xem trước phải duyệt lại", async () => {
  const [a, b] = await wh();
  await importFile(await xlsx(header, ["X", "Oil", "L", 0, 0]), a.id);
  const f = await xlsx(header, ["X", "Oil", "L", 1, 500]);
  const preview = await (await post(f, a.id)).json();
  await db.update(products).set({ warehouseId: b.id });
  expect((await post(f, a.id, preview.dauXemTruoc, b.id)).status).toBe(409);
});
it.each([
  ["Số lượng", "Số lượng tồn"],
  ["Số lượng tồn", "Số lượng"],
])("từ chối hai cột %s và %s", async (first, second) => {
  const [a] = await wh();
  const r = await post(
    await xlsx(["Mã hàng", "Tên hàng", first, second, "Giá trị tồn"], ["X", "Oil", 2, 10, 50000]),
    a.id,
  );
  expect(r.status).toBe(400);
  expect((await r.json()).message).toContain("Số lượng tồn");
  expect(await db.select().from(products)).toHaveLength(0);
});

it("không đoán mã khi mẫu số chứa tiền tố", async () => {
  const [a] = await wh();
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("MISA");
  ws.addRows([header, [1, "Oil", "L", 8, 40000]]);
  ws.getCell("A2").numFmt = '"SP-"000';
  const preview = await importFile(new File([new Uint8Array(await wb.xlsx.writeBuffer())], "misa.xlsx"), a.id);
  expect(preview.tomTat.loi).toBe(1);
  expect(await db.select().from(products)).toHaveLength(0);
});

it.each(["D2:D3", "E2:E3", "D2:E2"])("chặn mọi dòng dùng ô gộp %s, vẫn ghi hàng hợp lệ", async (range) => {
  const [w] = await db.insert(warehouses).values({ name: "A" }).returning();
  const wb = new ExcelJS.Workbook(),
    ws = wb.addWorksheet("MISA");
  ws.addRows([header, ["A", "Dầu", "L", 10, 100000], ["B", "Nước", "L", 5, 50000], ["C", "Khác", "L", 2, 20000]]);
  ws.mergeCells(range);
  const preview = await importFile(new File([new Uint8Array(await wb.xlsx.writeBuffer())], "m.xlsx"), w.id);
  const expected = range === "D2:E2" ? [2] : [2, 3];
  expect(preview.loi.map((x: { dongExcel: number }) => x.dongExcel)).toEqual(expected);
  expect((await db.select().from(products)).map((x) => x.code).sort()).toEqual(
    expected.length === 1 ? ["B", "C"] : ["C"],
  );
  expect(await db.select().from(inventoryTransactions)).toHaveLength(3 - expected.length);
});
it.each(["khách hàng", "nhà cung cấp"])("không nhân đôi nợ %s khi gộp ô", async (type) => {
  const wb = new ExcelJS.Workbook(),
    ws = wb.addWorksheet("MISA");
  ws.addRows([
    ["Danh sách"],
    ["Mã " + type, "Tên " + type, "Công nợ"],
    ["A", "Lan", 100000],
    ["B", "Mai", 50000],
    ["C", "Minh", 30000],
  ]);
  ws.mergeCells("A1:C1");
  ws.mergeCells("C3:C4");
  const preview = await importFile(new File([new Uint8Array(await wb.xlsx.writeBuffer())], "m.xlsx"));
  expect(preview.tomTat).toMatchObject({ loi: 2, themMoi: 1 });
  const rows = await db.select().from(type === "khách hàng" ? customers : suppliers);
  expect(rows).toMatchObject([{ code: "C", openingDebt: 30000 }]);
});
it("bỏ tiêu đề lặp trước khi đếm mã trùng, không bỏ khách tên Tổng công ty", async () => {
  const h = ["Mã khách hàng", "Tên khách hàng", "Địa chỉ"];
  const preview = await importFile(
    await xlsx(h, ["A", "Tổng công ty ABC", "HN"], h, ["B", "Mai", "HCM"], h, ["CONG", "Công", "HN"]),
  );
  expect(preview.tomTat).toMatchObject({ loi: 0, boQua: 2, themMoi: 3 });
  expect(await db.select().from(customers)).toHaveLength(3);
});
it("không tạo sản phẩm từ tiêu đề lặp và dòng cộng", async () => {
  const [w] = await db.insert(warehouses).values({ name: "A" }).returning();
  const h = header.slice(0, 3);
  await importFile(await xlsx(h, ["A", "Dầu", "L"], h, ["B", "Nhớt", "L"]), w.id);
  await importFile(await xlsx(header, ["Cộng", "Nhóm 1", "L", 15, 150000]), w.id);
  expect((await db.select().from(products)).map((p) => p.code).sort()).toEqual(["A", "B"]);
});
it("không cộng SUBTOTAL lần hai vào nợ đầu kỳ", async () => {
  const h = ["Mã khách hàng", "Tên khách hàng", "Công nợ"];
  await importFile(
    await xlsx(
      h,
      ["A", "Lan", 100000],
      ["B", "Mai", 50000],
      ["Tổng cộng", "Nhóm 1", { formula: "SUBTOTAL(9,C2:C3)", result: 150000 }],
    ),
  );
  const rows = await db.select().from(customers);
  expect(rows.reduce((sum, x) => sum + Number(x.openingDebt), 0)).toBe(150000);
});
