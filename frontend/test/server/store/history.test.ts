import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/server/db/client", () => import("@test/db"));

import { db, resetDb } from "@test/db";
import { inventoryTransactions, products, salesInvoiceItems, salesInvoices, warehouses } from "@/server/db/schema";
import { getInvoiceDetail, searchInvoices, searchTransactions } from "@/server/store/history";
import { docThamSoTraCuu } from "@/server/thamSoTraCuu";

beforeEach(resetDb);

async function gieo() {
  const [khoA] = await db.insert(warehouses).values({ name: "Kho A" }).returning();
  const [khoB] = await db.insert(warehouses).values({ name: "Kho B" }).returning();
  const [dau] = await db
    .insert(products)
    .values({ code: "DN-01", name: "Dầu nhớt 15W40", warehouseId: khoA.id })
    .returning();
  const [mo] = await db
    .insert(products)
    .values({ code: "MB-02", name: "Mỡ bôi trơn", warehouseId: khoB.id })
    .returning();
  await db.insert(inventoryTransactions).values([
    {
      productId: dau.id,
      type: "import",
      quantity: 10,
      counterparty: "NCC Mẫu",
      createdAt: new Date("2026-11-01T02:00:00Z"),
    },
    { productId: mo.id, type: "export", quantity: -2, note: "giao gấp", createdAt: new Date("2026-11-20T02:00:00Z") },
  ]);
  const [hd1] = await db
    .insert(salesInvoices)
    .values({
      customerName: "Khách Một",
      total: 300,
      warehouseId: khoA.id,
      createdAt: new Date("2026-11-05T02:00:00Z"),
    })
    .returning();
  const [hd2] = await db
    .insert(salesInvoices)
    .values({
      customerName: "Khách Hai",
      total: 700,
      warehouseId: khoB.id,
      createdAt: new Date("2026-11-25T02:00:00Z"),
    })
    .returning();
  await db.insert(salesInvoiceItems).values([
    {
      invoiceId: hd1.id,
      productId: dau.id,
      productName: "Dầu nhớt 15W40",
      unitPrice: 150,
      quantity: 2,
      lineTotal: 300,
    },
    { invoiceId: hd2.id, productId: mo.id, productName: "Mỡ bôi trơn", unitPrice: 700, quantity: 1, lineTotal: 700 },
  ]);
  return { khoA, khoB, hd1 };
}

describe("tra lại phiếu kho", () => {
  it("lọc theo khoảng ngày, loại, kho và chữ không dấu; chia trang giữ tổng", async () => {
    const { khoB } = await gieo();
    const tatCa = await searchTransactions({ trang: 1, moiTrang: 1 });
    expect(tatCa).toMatchObject({ total: 2, truncated: false });
    expect(tatCa.transactions.map((t) => t.productCode)).toEqual(["MB-02"]); // mới nhất trước

    const thang11Dau = await searchTransactions({
      trang: 1,
      moiTrang: 10,
      tu: new Date("2026-10-31T17:00:00Z"),
      truoc: new Date("2026-11-10T17:00:00Z"),
    });
    expect(thang11Dau.transactions.map((t) => t.productCode)).toEqual(["DN-01"]);
    expect((await searchTransactions({ trang: 1, moiTrang: 10, type: "export" })).total).toBe(1);
    expect(
      (await searchTransactions({ trang: 1, moiTrang: 10, warehouseIds: [khoB.id] })).transactions[0].warehouseName,
    ).toBe("Kho B");
    expect((await searchTransactions({ trang: 1, moiTrang: 10, tuKhoa: "dau nhot" })).total).toBe(1);
    expect((await searchTransactions({ trang: 1, moiTrang: 10, tuKhoa: "giao gap" })).total).toBe(1);
  });
});

describe("tra lại hoá đơn", () => {
  it("tổng tiền là của mọi hoá đơn khớp, tìm được theo mã hàng trong dòng", async () => {
    const { khoA } = await gieo();
    const trang1 = await searchInvoices({ trang: 1, moiTrang: 1 });
    expect(trang1).toMatchObject({ total: 2, sum: 1000, truncated: false });
    expect(trang1.invoices).toHaveLength(1);

    expect(await searchInvoices({ trang: 1, moiTrang: 10, tuKhoa: "DN-01" })).toMatchObject({ total: 1, sum: 300 });
    expect(
      await searchInvoices({
        trang: 1,
        moiTrang: 10,
        warehouseIds: [khoA.id],
        truoc: new Date("2026-11-30T17:00:00Z"),
        tu: new Date("2026-10-31T17:00:00Z"),
      }),
    ).toMatchObject({ total: 1, sum: 300 });
    expect(await searchInvoices({ trang: 1, moiTrang: 10, tuKhoa: "không có gì khớp" })).toMatchObject({
      total: 0,
      sum: 0,
    });
  });

  it("chi tiết hoá đơn kèm mã hàng; id lạ thì không có", async () => {
    const { hd1 } = await gieo();
    const ct = await getInvoiceDetail(hd1.id);
    expect(ct?.invoice.customerName).toBe("Khách Một");
    expect(ct?.items).toMatchObject([{ productCode: "DN-01", lineTotal: 300 }]);
    expect(await getInvoiceDetail("00000000-0000-0000-0000-000000000000")).toBeUndefined();
  });
});

describe("docThamSoTraCuu", () => {
  const doc = (s: string) => docThamSoTraCuu(new URLSearchParams(s));

  it("ngày sai khuôn hoặc ngược thì báo lỗi, không lọc bừa", () => {
    expect(doc("from=01/11/2026").loi).toBe("Ngày phải có dạng YYYY-MM-DD.");
    expect(doc("to=2026-02-30").loi).toBe("Ngày phải có dạng YYYY-MM-DD.");
    expect(doc("from=2026-11-10&to=2026-11-01").loi).toBe("Ngày bắt đầu đang sau ngày kết thúc.");
  });

  it("ngày theo giờ Việt Nam, cận trên mở; trang và cỡ trang bị chặn trần", () => {
    const { loc } = doc("from=2026-11-01&to=2026-11-01&page=0&pageSize=9999&q=abc&warehouseIds=a,,b");
    expect(loc?.tu?.toISOString()).toBe("2026-10-31T17:00:00.000Z");
    expect(loc?.truoc?.toISOString()).toBe("2026-11-01T17:00:00.000Z");
    expect(loc).toMatchObject({ trang: 1, moiTrang: 200, tuKhoa: "abc", warehouseIds: ["a", "b"] });
    expect(doc("").loc).toMatchObject({ trang: 1, moiTrang: 50, tu: undefined, warehouseIds: undefined });
  });
});
