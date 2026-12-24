import { checkWrite } from "@/server/store/writeId";
import { and, asc, eq, getTableColumns, isNotNull, isNull, lt, sql } from "drizzle-orm";
import { dauNgayVN, ngayCuaVN } from "@/lib/ngayVN";
import { db } from "@/server/db/client";
import { customers, invoicePayments, salesInvoices } from "@/server/db/schema";

/**
 * Công nợ phải thu, suy từ sổ thanh toán: còn nợ = tổng hoá đơn − tổng đã thu.
 *
 * CHỈ hoá đơn có hạn thanh toán mới được theo dõi. Hoá đơn không đặt hạn (kể
 * cả mọi hoá đơn cũ) là "không theo dõi", không phải "đã trả" và cũng không
 * phải "đang nợ" — màn hình phải nói ra điều đó. Nợ đầu kỳ của khách không có
 * hạn nên chỉ cộng riêng.
 */

export const SAP_DEN_HAN_NGAY = 7;

export class InvoiceNotFoundError extends Error {}
export class InvalidPaymentError extends Error {}

export type Nhom = "qua_han" | "sap_den_han" | "chua_den_han";

/** Số ngày từ ngày `a` tới ngày `b` (chuỗi `YYYY-MM-DD`). */
function cachNgay(a: string, b: string): number {
  return Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000);
}

/** Tổng đã thu của một hoá đơn, tính ngay trong truy vấn. Postgres trả `sum` kiểu số lớn dưới dạng CHUỖI. */
const tongDaThu = sql<string>`coalesce(sum(${invoicePayments.amount}), 0)`;

export async function listReceivables(bayGio = new Date()) {
  return db.transaction((reader) => readReceivables(reader, bayGio), {
    isolationLevel: "repeatable read",
    accessMode: "read only",
  });
}

async function readReceivables(reader: Pick<typeof db, "select">, bayGio: Date) {
  const homNay = ngayCuaVN(bayGio);
  // MỘT truy vấn, chỉ giữ hoá đơn còn nợ. Bản trước nạp mọi hoá đơn có hạn (kể cả đã trả hết) rồi đưa cả danh sách id
  // vào truy vấn thứ hai: quá 65.535 hoá đơn thì Postgres từ chối vì quá số tham số, trang Công nợ lỗi 500.
  const hoaDon = await reader
    .select({ ...getTableColumns(salesInvoices), daThu: tongDaThu })
    .from(salesInvoices)
    .leftJoin(invoicePayments, eq(invoicePayments.invoiceId, salesInvoices.id))
    .where(isNotNull(salesInvoices.dueDate))
    .groupBy(salesInvoices.id)
    .having(sql`${salesInvoices.total} - ${tongDaThu} > 0`)
    .orderBy(asc(salesInvoices.dueDate), asc(salesInvoices.createdAt));

  const items = hoaDon
    .map((h) => {
      const paid = Number(h.daThu);
      const hanNgay = ngayCuaVN(h.dueDate as Date);
      const conNgay = cachNgay(homNay, hanNgay);
      const nhom: Nhom = conNgay < 0 ? "qua_han" : conNgay <= SAP_DEN_HAN_NGAY ? "sap_den_han" : "chua_den_han";
      return {
        invoiceId: h.id,
        customerId: h.customerId,
        customerName: h.customerName,
        createdAt: h.createdAt,
        dueDate: hanNgay,
        total: h.total,
        paid,
        remaining: h.total - paid,
        /** Âm = đã quá hạn bấy nhiêu ngày. */
        daysLeft: conNgay,
        group: nhom,
      };
    })
    .filter((x) => x.remaining > 0);

  const cong = (loc: (x: (typeof items)[number]) => boolean) => {
    const ds = items.filter(loc);
    return { count: ds.length, amount: ds.reduce((s, x) => s + x.remaining, 0) };
  };

  // Không biết đã thu hay chưa (bán thu tiền ngay cũng nằm đây): chỉ đếm, không cộng vào công nợ.
  const [chuaHan] = await reader
    .select({ count: sql<number>`count(*)::integer` })
    .from(salesInvoices)
    .where(isNull(salesInvoices.dueDate));

  const [dauKy] = await reader
    .select({
      amount: sql<string | null>`sum(${customers.openingDebt})`,
      count: sql<number>`count(${customers.openingDebt})::integer`,
    })
    .from(customers)
    .where(sql`${customers.openingDebt} > 0`);

  return {
    today: homNay,
    items,
    summary: {
      all: cong(() => true),
      overdue: cong((x) => x.group === "qua_han"),
      dueSoon: cong((x) => x.group === "sap_den_han"),
    },
    openingDebt: { count: dauKy?.count ?? 0, amount: Number(dauKy?.amount ?? 0) },
    noDueDate: { count: chuaHan?.count ?? 0 },
  };
}

export type Receivables = Awaited<ReturnType<typeof listReceivables>>;

/**
 * Chỉ đếm hoá đơn có hạn đã qua (theo NGÀY VIỆT NAM) mà còn nợ, cho chuông ở thanh trên, nơi gọi mỗi lần chuyển trang.
 * Không nạp danh sách: cùng kết quả với `listReceivables().summary.overdue`, nhưng chỉ trả hai con số.
 */
export async function demQuaHan(bayGio = new Date()) {
  const dauHomNay = dauNgayVN(ngayCuaVN(bayGio)) as Date;
  const conNo = db
    .select({ conLai: sql<number>`${salesInvoices.total} - ${tongDaThu}`.as("con_lai") })
    .from(salesInvoices)
    .leftJoin(invoicePayments, eq(invoicePayments.invoiceId, salesInvoices.id))
    .where(and(isNotNull(salesInvoices.dueDate), lt(salesInvoices.dueDate, dauHomNay)))
    .groupBy(salesInvoices.id)
    .having(sql`${salesInvoices.total} - ${tongDaThu} > 0`)
    .as("con_no");
  const [r] = await db
    .select({ count: sql<number>`count(*)::integer`, amount: sql<string>`coalesce(sum(${conNo.conLai}), 0)` })
    .from(conNo);
  return { count: r?.count ?? 0, amount: Number(r?.amount ?? 0) };
}

export async function addPayment(input: {
  writeId?: string;
  invoiceId: string;
  amount: number;
  method: "cash" | "bank_transfer" | "other";
  paidAt?: Date;
  note?: string;
  laAdmin: boolean;
}) {
  const { amount } = input;
  if (!Number.isInteger(amount) || amount === 0) {
    throw new InvalidPaymentError("Số tiền phải là số nguyên khác 0 (đơn vị đồng).");
  }
  if (amount < 0 && !input.laAdmin) {
    throw new InvalidPaymentError("Chỉ quản trị viên được ghi số âm để sửa khoản thu nhầm.");
  }
  if (amount < 0 && !input.note?.trim()) {
    throw new InvalidPaymentError("Ghi số âm phải kèm lý do.");
  }

  return db.transaction(async (tx) => {
    if (input.writeId) await checkWrite(tx, invoicePayments, input.writeId);
    // Khoá dòng hoá đơn: hai người cùng ghi thu một lúc phải xếp hàng, không cùng đọc một số dư cũ.
    const [h] = await tx
      .select()
      .from(salesInvoices)
      .where(eq(salesInvoices.id, input.invoiceId))
      .limit(1)
      .for("update");
    if (!h) throw new InvoiceNotFoundError("Không tìm thấy hoá đơn.");
    // Không có khoản thu trước ngày lập hoá đơn (so theo ngày Việt Nam).
    if (input.paidAt && ngayCuaVN(input.paidAt) < ngayCuaVN(h.createdAt)) {
      throw new InvalidPaymentError(
        `Ngày thu không được trước ngày lập hoá đơn (${ngayCuaVN(h.createdAt).split("-").reverse().join("/")}).`,
      );
    }

    const [d] = await tx
      .select({ tong: sql<string | null>`sum(${invoicePayments.amount})` })
      .from(invoicePayments)
      .where(eq(invoicePayments.invoiceId, h.id));
    const daThu = Number(d?.tong ?? 0);
    const sau = daThu + amount;
    if (sau > h.total) {
      throw new InvalidPaymentError(`Thu vượt số còn nợ: còn ${(h.total - daThu).toLocaleString("vi-VN")} đồng.`);
    }
    if (sau < 0) throw new InvalidPaymentError("Tổng đã thu không thể âm.");

    const [p] = await tx
      .insert(invoicePayments)
      .values({
        id: input.writeId,
        invoiceId: h.id,
        amount,
        method: input.method,
        paidAt: input.paidAt,
        note: input.note?.trim() || null,
      })
      .returning();

    // Khi ghi lùi, tổng cuối vẫn có thể hợp lệ dù một ngày ở giữa bị âm
    // hoặc thu vượt. Kiểm tra trong cùng giao dịch để hoàn tác cả dòng vừa ghi.
    if (input.paidAt) {
      const ngay = sql`(${invoicePayments.paidAt} at time zone 'Asia/Ho_Chi_Minh')::date`;
      const so = tx
        .select({
          ngay: sql`${ngay}`.as("ngay"),
          daThu: sql`sum(sum(${invoicePayments.amount})) over (order by ${ngay})`.as("da_thu"),
        })
        .from(invoicePayments)
        .where(eq(invoicePayments.invoiceId, h.id))
        .groupBy(ngay)
        .as("so");
      const [sai] = await tx
        .select({ ngay: sql<string>`to_char(${so.ngay}, 'DD/MM/YYYY')` })
        .from(so)
        .where(sql`${so.ngay} >= ${ngayCuaVN(input.paidAt)}::date and (${so.daThu} < 0 or ${so.daThu} > ${h.total})`)
        .orderBy(so.ngay)
        .limit(1);
      if (sai)
        throw new InvalidPaymentError(
          `Khoản này khiến tổng đã thu cuối ngày ${sai.ngay} âm hoặc vượt giá trị hoá đơn.`,
        );
    }
    return { payment: p, remaining: h.total - sau };
  });
}

export class DueDateConflictError extends Error {}
export class InvalidDueDateError extends Error {}

export async function setDueDate(invoiceId: string, han: Date | null, expectedDueDate: string | null) {
  return db.transaction(async (tx) => {
    const [invoice] = await tx
      .select({ createdAt: salesInvoices.createdAt, dueDate: salesInvoices.dueDate })
      .from(salesInvoices)
      .where(eq(salesInvoices.id, invoiceId))
      .for("update");
    if (!invoice) throw new InvoiceNotFoundError("Không tìm thấy hoá đơn.");
    // Đối chiếu sau khi khoá dòng để thấy cả thay đổi vừa được giao dịch khác ghi.
    if ((invoice.dueDate ? ngayCuaVN(invoice.dueDate) : null) !== expectedDueDate) {
      throw new DueDateConflictError("Hạn thanh toán đã thay đổi. Hãy mở lại hoá đơn để kiểm tra trước khi lưu.");
    }
    if (han && ngayCuaVN(han) < ngayCuaVN(invoice.createdAt)) {
      throw new InvalidDueDateError("Hạn thanh toán không được trước ngày lập hoá đơn.");
    }
    const [h] = await tx.update(salesInvoices).set({ dueDate: han }).where(eq(salesInvoices.id, invoiceId)).returning();
    return h;
  });
}
