import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/server/db/client", () => import("@test/db"));

import { db, resetDb } from "@test/db";
import { duLieuBieuMau, YeuCauKhongHopLe } from "@/server/bieuMau";
import { renderDocument } from "@/server/brain";
import { customers, products, salesInvoiceItems, salesInvoices, warehouses } from "@/server/db/schema";
import { addPayment } from "@/server/store/receivables";

beforeEach(resetDb);
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

const HAN = new Date("2026-12-01T03:00:00Z");

async function gieo() {
  const [kho] = await db.insert(warehouses).values({ name: "Kho A" }).returning();
  const [dau] = await db
    .insert(products)
    .values({ code: "DN-01", name: "Dầu mẫu", warehouseId: kho.id, price: 1500, unit: "Lít" })
    .returning();
  const [khach] = await db
    .insert(customers)
    .values({ name: "Công ty Mẫu", taxCode: "0990002918", openingDebt: 700 })
    .returning();
  const hd = async (customerId: string | null, total: number, dueDate: Date | null) => {
    const [h] = await db
      .insert(salesInvoices)
      .values({ customerId, customerName: customerId ? "Công ty Mẫu" : "Khách lẻ", total, dueDate })
      .returning();
    await db.insert(salesInvoiceItems).values({
      invoiceId: h.id,
      productId: dau.id,
      productName: "Dầu mẫu",
      unitPrice: total,
      quantity: 1,
      lineTotal: total,
    });
    return h;
  };
  return { dau, khach, hd };
}

describe("dữ liệu biểu mẫu lấy từ database", () => {
  it("báo giá: giá và thành tiền của hệ thống, không nhận từ trình duyệt", async () => {
    const { dau, khach } = await gieo();
    const kq = await duLieuBieuMau({
      mau: "bao_gia",
      customerId: khach.id,
      items: [{ productId: dau.id, expectedUnitPrice: 1500, quantity: 2.5 }],
    });
    expect(kq.dong).toEqual([{ ten: "Dầu mẫu", don_vi: "Lít", so_luong: 2.5, don_gia: 1500, thanh_tien: 3750 }]);
    expect(kq.doi_tac).toMatchObject({ ten: "Công ty Mẫu", ma_so_thue: "0990002918" });
    expect(kq.hieu_luc_den).toBeNull();
    const vangLai = await duLieuBieuMau({
      mau: "bao_gia",
      customerName: " Anh Ba ",
      items: [{ productId: dau.id, expectedUnitPrice: 1500, quantity: 1 }],
    });
    expect(vangLai.doi_tac).toEqual({ ten: "Anh Ba" });
  });

  it("từ chối yêu cầu hỏng", async () => {
    const { dau } = await gieo();
    const KHONG_CO = "00000000-0000-0000-0000-000000000000";
    for (const items of [
      [],
      [{ productId: dau.id, expectedUnitPrice: 1500, quantity: 0 }],
      [{ productId: "x", quantity: 1 }],
      [null],
    ]) {
      await expect(duLieuBieuMau({ mau: "bao_gia", items: items as never })).rejects.toThrow(YeuCauKhongHopLe);
    }
    await expect(
      duLieuBieuMau({
        mau: "bao_gia",
        customerId: "x",
        items: [{ productId: dau.id, expectedUnitPrice: 1500, quantity: 1 }],
      }),
    ).rejects.toThrow("Khách hàng không hợp lệ");
    await expect(
      duLieuBieuMau({ mau: "bao_gia", items: [{ productId: KHONG_CO, expectedUnitPrice: 1500, quantity: 1 }] }),
    ).rejects.toThrow("không còn trong danh mục");
    await expect(duLieuBieuMau({ mau: "de_nghi_thanh_toan", invoiceId: "x" })).rejects.toThrow("Hoá đơn không hợp lệ");
    await expect(duLieuBieuMau({ mau: "de_nghi_thanh_toan", invoiceId: KHONG_CO })).rejects.toThrow(
      "Không tìm thấy hoá đơn",
    );
  });

  it("không suy ra công nợ từ hoá đơn chưa đặt hạn, vẫn cho lập biên bản giao nhận", async () => {
    const { hd, khach } = await gieo();
    for (const customerId of [null, khach.id]) {
      const h = await hd(customerId, 100000, null);
      await expect(duLieuBieuMau({ mau: "de_nghi_thanh_toan", invoiceId: h.id })).rejects.toThrow("chưa theo dõi");
      await expect(duLieuBieuMau({ mau: "bien_ban_giao_nhan", invoiceId: h.id })).resolves.toMatchObject({
        tong: 100000,
      });
      if (!customerId)
        await expect(duLieuBieuMau({ mau: "doi_chieu_cong_no", invoiceId: h.id })).rejects.toThrow("chưa theo dõi");
    }
  });

  it("đề nghị thanh toán: đã thu lấy từ sổ thanh toán", async () => {
    const { khach, hd } = await gieo();
    const h = await hd(khach.id, 1000, HAN);
    await addPayment({ invoiceId: h.id, amount: 300, method: "cash", laAdmin: false });
    const kq = await duLieuBieuMau({ mau: "de_nghi_thanh_toan", invoiceId: h.id });
    expect(kq).toMatchObject({ tong: 1000, da_thu: 300, han_thanh_toan: "2026-12-01" });
  });

  it("đối chiếu công nợ: gồm hoá đơn có hạn còn nợ, nói ra phần không nằm trong bảng", async () => {
    const { khach, hd } = await gieo();
    const h = await hd(khach.id, 1000, HAN);
    await hd(khach.id, 500, HAN);
    await hd(khach.id, 200, null);
    const kq = await duLieuBieuMau({ mau: "doi_chieu_cong_no", invoiceId: h.id });
    expect(kq.hoa_don?.map((x) => x.tong).sort()).toEqual([1000, 500].sort());
    expect(kq.ghi_chu).toHaveLength(2);
    expect(kq.ghi_chu?.join(" ")).toContain("nợ đầu kỳ 700₫");
    expect(kq.ghi_chu?.join(" ")).toContain("1 hoá đơn không đặt hạn");
  });

  it("đối chiếu công nợ của khách không hồ sơ chỉ gồm đúng hoá đơn đang mở", async () => {
    const { hd } = await gieo();
    const h = await hd(null, 800, HAN);
    await hd(null, 900, HAN);
    const kq = await duLieuBieuMau({ mau: "doi_chieu_cong_no", invoiceId: h.id });
    expect(kq.hoa_don).toMatchObject([{ tong: 800, da_thu: 0 }]);
    expect(kq.ghi_chu?.[0]).toContain("không có hồ sơ");
  });

  it("khách đã trả hết thì không lập biên bản rỗng", async () => {
    const { khach, hd } = await gieo();
    const h = await hd(khach.id, 100, HAN);
    await addPayment({ invoiceId: h.id, amount: 100, method: "cash", laAdmin: false });
    await expect(duLieuBieuMau({ mau: "doi_chieu_cong_no", invoiceId: h.id })).rejects.toThrow(
      "không còn hoá đơn có hạn",
    );
  });
});

describe("renderDocument", () => {
  it("gửi đúng đường /tools/document-render kèm dữ liệu", async () => {
    vi.stubEnv("BRAIN_URL", "http://brain.test");
    vi.stubEnv("BRAIN_API_TOKEN", "tok-123");
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValue(new Response(JSON.stringify({ ok: true }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    await renderDocument({ mau: "bao_gia" } as never);
    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toBe("http://brain.test/tools/document-render");
    expect(init?.method).toBe("POST");
    expect(JSON.parse(String(init?.body))).toEqual({ mau: "bao_gia" });
  });
});
