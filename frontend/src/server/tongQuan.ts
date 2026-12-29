import { salesLineTotal } from "@/lib/salesQuantity";
import { and, eq, gte } from "drizzle-orm";
import { congNgay, dauNgayVN, ngayCuaVN } from "@/lib/ngayVN";
import { db } from "@/server/db/client";
import { inventoryTransactions, salesInvoices } from "@/server/db/schema";

/**
 * Số liệu bốn chỉ số của trang tổng quan, theo NGÀY VIỆT NAM.
 *
 * "Nhập hàng" là tiền ghi trên phiếu nhập (số lượng × giá vốn của lô), không
 * phải mọi chi phí: ANSER chưa có sổ chi phí. Phiếu chưa ghi giá KHÔNG được
 * tính là 0 đồng; nó được đếm riêng để màn hình nói ra.
 */

export type NgayTongQuan = {
  ngay: string;
  doanhThu: number;
  soHoaDon: number;
  /** Tổng các phiếu nhập CÓ giá. */
  tienNhap: number;
  phieuCoGia: number;
  phieuThieuGia: number;
};

export type KyNhap = { tienNhap: number | null; phieuThieuGia: number };

/** Cộng các ngày; có phiếu mà không phiếu nào có giá thì "chưa biết" (null). */
export function gopNhap(cac: NgayTongQuan[]): KyNhap {
  const coGia = cac.reduce((s, d) => s + d.phieuCoGia, 0);
  const thieu = cac.reduce((s, d) => s + d.phieuThieuGia, 0);
  const tien = cac.reduce((s, d) => s + d.tienNhap, 0);
  return { tienNhap: coGia === 0 && thieu > 0 ? null : tien, phieuThieuGia: thieu };
}

/** Bảy ngày gần nhất, phần tử cuối là hôm nay. */
export async function layBayNgay(bayGio = new Date()): Promise<NgayTongQuan[]> {
  const homNay = ngayCuaVN(bayGio);
  const cac: NgayTongQuan[] = Array.from({ length: 7 }, (_, i) => ({
    ngay: congNgay(homNay, i - 6),
    doanhThu: 0,
    soHoaDon: 0,
    tienNhap: 0,
    phieuCoGia: 0,
    phieuThieuGia: 0,
  }));
  const theoNgay = new Map(cac.map((d) => [d.ngay, d]));
  const tu = dauNgayVN(cac[0].ngay) as Date;

  const [hoaDon, phieu] = await Promise.all([
    db
      .select({ total: salesInvoices.total, createdAt: salesInvoices.createdAt })
      .from(salesInvoices)
      .where(gte(salesInvoices.createdAt, tu)),
    db
      .select({
        quantity: inventoryTransactions.quantity,
        unitCost: inventoryTransactions.unitCost,
        createdAt: inventoryTransactions.createdAt,
      })
      .from(inventoryTransactions)
      .where(and(eq(inventoryTransactions.type, "import"), gte(inventoryTransactions.createdAt, tu))),
  ]);

  for (const h of hoaDon) {
    const d = theoNgay.get(ngayCuaVN(h.createdAt));
    if (!d) continue;
    d.doanhThu += h.total;
    d.soHoaDon += 1;
  }
  for (const p of phieu) {
    const d = theoNgay.get(ngayCuaVN(p.createdAt));
    if (!d) continue;
    if (p.unitCost === null) {
      d.phieuThieuGia += 1;
    } else {
      d.tienNhap += salesLineTotal(p.unitCost, p.quantity);
      d.phieuCoGia += 1;
    }
  }
  return cac;
}
