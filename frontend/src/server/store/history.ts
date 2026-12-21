import { and, desc, eq, gte, inArray, lt, type SQL } from "drizzle-orm";
import { khopTuKhoa } from "@/lib/timKiem";
import { db } from "@/server/db/client";
import { invoiceIdsInWarehouses } from "@/server/store/sales";
import {
  inventoryTransactions,
  invoicePayments,
  products,
  salesInvoiceItems,
  salesInvoices,
  warehouses,
} from "@/server/db/schema";

/**
 * Tra lại phiếu kho và hoá đơn của bất kỳ khoảng ngày nào, có tìm theo chữ và
 * chia trang.
 *
 * Chữ được lọc ở máy chủ SAU khi đọc các dòng trong khoảng ngày (để tìm không
 * dấu), nên mỗi lần đọc tối đa `TRAN_DOC` dòng; vượt trần thì trả `truncated`
 * và người dùng phải thu hẹp khoảng ngày — không lặng lẽ thiếu dòng.
 */

export const TRAN_DOC = 20_000;

export type KhoangTraCuu = {
  tu?: Date;
  /** Cận trên MỞ (00:00 ngày liền sau ngày cuối). */
  truoc?: Date;
  tuKhoa?: string;
  warehouseIds?: string[];
  trang: number;
  moiTrang: number;
};

function catTrang<T>(rows: T[], trang: number, moiTrang: number) {
  return rows.slice((trang - 1) * moiTrang, trang * moiTrang);
}

export async function searchTransactions(loc: KhoangTraCuu & { type?: string }) {
  const dk: SQL[] = [];
  if (loc.tu) dk.push(gte(inventoryTransactions.createdAt, loc.tu));
  if (loc.truoc) dk.push(lt(inventoryTransactions.createdAt, loc.truoc));
  if (loc.type) dk.push(eq(inventoryTransactions.type, loc.type));
  if (loc.warehouseIds) dk.push(inArray(products.warehouseId, loc.warehouseIds));

  const rows = await db
    .select({
      id: inventoryTransactions.id,
      productId: inventoryTransactions.productId,
      type: inventoryTransactions.type,
      quantity: inventoryTransactions.quantity,
      unitCost: inventoryTransactions.unitCost,
      counterparty: inventoryTransactions.counterparty,
      note: inventoryTransactions.note,
      sourceType: inventoryTransactions.sourceType,
      sourceId: inventoryTransactions.sourceId,
      createdAt: inventoryTransactions.createdAt,
      productCode: products.code,
      productName: products.name,
      warehouseName: warehouses.name,
    })
    .from(inventoryTransactions)
    .innerJoin(products, eq(inventoryTransactions.productId, products.id))
    .innerJoin(warehouses, eq(products.warehouseId, warehouses.id))
    .where(dk.length ? and(...dk) : undefined)
    .orderBy(desc(inventoryTransactions.createdAt), desc(inventoryTransactions.id))
    .limit(TRAN_DOC + 1);

  const khop = rows
    .slice(0, TRAN_DOC)
    .filter((r) => khopTuKhoa(loc.tuKhoa ?? "", r.productCode, r.productName, r.counterparty, r.note));

  return {
    transactions: catTrang(khop, loc.trang, loc.moiTrang),
    total: khop.length,
    truncated: rows.length > TRAN_DOC,
  };
}

export type TransactionHistoryRow = Awaited<ReturnType<typeof searchTransactions>>["transactions"][number];

export async function searchInvoices(loc: KhoangTraCuu) {
  const dk: SQL[] = [];
  if (loc.tu) dk.push(gte(salesInvoices.createdAt, loc.tu));
  if (loc.truoc) dk.push(lt(salesInvoices.createdAt, loc.truoc));
  if (loc.warehouseIds) dk.push(inArray(salesInvoices.id, invoiceIdsInWarehouses(loc.warehouseIds)));

  const hoaDon = await db
    .select()
    .from(salesInvoices)
    .where(dk.length ? and(...dk) : undefined)
    .orderBy(desc(salesInvoices.createdAt), desc(salesInvoices.id))
    .limit(TRAN_DOC + 1);
  const trongTran = hoaDon.slice(0, TRAN_DOC);

  let khop = trongTran;
  if (loc.tuKhoa?.trim() && trongTran.length) {
    // Tìm cả trong dòng hàng: "hoá đơn nào có mã này".
    const dong = await db
      .select({
        invoiceId: salesInvoiceItems.invoiceId,
        productName: salesInvoiceItems.productName,
        productCode: products.code,
      })
      .from(salesInvoiceItems)
      .leftJoin(products, eq(salesInvoiceItems.productId, products.id))
      .where(
        inArray(
          salesInvoiceItems.invoiceId,
          trongTran.map((h) => h.id),
        ),
      );
    const theoHoaDon = new Map<string, string[]>();
    for (const d of dong) {
      const ds = theoHoaDon.get(d.invoiceId) ?? [];
      ds.push(`${d.productCode ?? ""} ${d.productName}`);
      theoHoaDon.set(d.invoiceId, ds);
    }
    khop = trongTran.filter((h) =>
      khopTuKhoa(loc.tuKhoa ?? "", h.customerName, h.note, ...(theoHoaDon.get(h.id) ?? [])),
    );
  }

  return {
    invoices: catTrang(khop, loc.trang, loc.moiTrang),
    total: khop.length,
    /** Tổng tiền của MỌI hoá đơn khớp, không chỉ trang đang xem. */
    sum: khop.reduce((s, h) => s + h.total, 0),
    truncated: hoaDon.length > TRAN_DOC,
  };
}

export async function getInvoiceDetail(id: string) {
  const [invoice] = await db.select().from(salesInvoices).where(eq(salesInvoices.id, id)).limit(1);
  if (!invoice) return undefined;
  const items = await db
    .select({
      id: salesInvoiceItems.id,
      productCode: products.code,
      productName: salesInvoiceItems.productName,
      unit: salesInvoiceItems.unit,
      unitPrice: salesInvoiceItems.unitPrice,
      quantity: salesInvoiceItems.quantity,
      lineTotal: salesInvoiceItems.lineTotal,
    })
    .from(salesInvoiceItems)
    .leftJoin(products, eq(salesInvoiceItems.productId, products.id))
    .where(eq(salesInvoiceItems.invoiceId, id))
    .orderBy(salesInvoiceItems.productName);
  const payments = await db
    .select()
    .from(invoicePayments)
    .where(eq(invoicePayments.invoiceId, id))
    .orderBy(invoicePayments.paidAt, invoicePayments.id);
  return { invoice, items, payments };
}

export type InvoiceDetail = NonNullable<Awaited<ReturnType<typeof getInvoiceDetail>>>;
