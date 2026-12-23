// Chuyển dữ liệu bán hàng trong DB thành đúng hình dạng Brain cần.
//
// Vì sao có file riêng: Brain KHÔNG được nối thẳng vào Postgres. Nó tính toán
// trên dữ liệu Body đưa sang, và chỉ đưa đúng phần cần cho báo cáo. Hai lý do:
//
//  1. Chủ quyền dữ liệu — Brain không cần biết mật khẩu, email khách, hay bất
//     kỳ cột nào ngoài dòng bán. Cho ít quyền hơn thì rò ít hơn.
//  2. Brain tính bằng CODE, không phải model sinh SQL. Một con số tài chính sai
//     mà nghe xuôi tai là loại lỗi không ai phát hiện tới lúc quyết toán.

import { and, eq, gte } from "drizzle-orm";
import type { BrainSaleLine } from "@/server/brain";
import { db } from "@/server/db/client";
import { products, salesInvoiceItems, salesInvoices } from "@/server/db/schema";
import { invoiceInWarehouses } from "@/server/store/sales";
import { vnIsoDate, vnStartOfDayMonthsAgo } from "@/server/vnTime";

/**
 * Lấy các dòng bán trong `months` tháng gần nhất, kèm giá vốn NẾU CÓ.
 *
 * Ngày (`date`) và mép cửa sổ đều theo giờ VN — Brain gom theo ngày/tháng/quý
 * từ chuỗi `date`, nên đơn 06:30 sáng 01/04 giờ VN phải ra `2026-04-01`, không
 * phải ngày UTC `2026-03-31`.
 *
 * Lọc theo kho lúc bán. Chỉ lấy giá vốn trên dòng hoá đơn.
 * Giá nhập lô sau không cho biết giá vốn lô đã bán. Giữ null để Brain
 * nhận biết dòng thiếu giá vốn, kể cả khi sản phẩm hiện có giá.
 */
export async function collectSaleLines(opts: {
  warehouseIds: string[];
  months?: number;
}): Promise<{ lines: BrainSaleLine[]; withCost: number; total: number }> {
  if (opts.warehouseIds.length === 0) return { lines: [], withCost: 0, total: 0 };

  const since = vnStartOfDayMonthsAgo(new Date(), opts.months ?? 12);

  const rows = await db
    .select({
      createdAt: salesInvoices.createdAt,
      productName: salesInvoiceItems.productName,
      quantity: salesInvoiceItems.quantity,
      lineTotal: salesInvoiceItems.lineTotal,
      unitCost: salesInvoiceItems.unitCost,
    })
    .from(salesInvoiceItems)
    .innerJoin(salesInvoices, eq(salesInvoiceItems.invoiceId, salesInvoices.id))
    // invoiceInWarehouses cần kho sản phẩm cho hoá đơn cũ chưa ghi warehouseId.
    .leftJoin(products, eq(salesInvoiceItems.productId, products.id))
    .where(and(gte(salesInvoices.createdAt, since), invoiceInWarehouses(opts.warehouseIds)));

  let withCost = 0;
  const lines: BrainSaleLine[] = rows.map((row) => {
    const unitCost = row.unitCost;
    if (unitCost !== null) withCost += 1;
    return {
      date: vnIsoDate(row.createdAt),
      revenue: row.lineTotal,
      product: row.productName,
      quantity: row.quantity,
      cogs: unitCost === null ? null : unitCost * row.quantity,
    };
  });

  return { lines, withCost, total: lines.length };
}
