import { inArray } from "drizzle-orm";
import { ngayCuaVN } from "@/lib/ngayVN";
import type { BrainDocumentParty, BrainDocumentRequest } from "@/server/brain";
import { db } from "@/server/db/client";
import { products } from "@/server/db/schema";
import { getCustomerById } from "@/server/store/customers";
import { getInvoiceDetail } from "@/server/store/history";
import { listReceivables } from "@/server/store/receivables";
import { getCompanySettings } from "@/server/store/settings";

/**
 * Gom dữ liệu cho một biểu mẫu. Số liệu lấy từ database, KHÔNG nhận giá hay
 * tổng từ trình duyệt; trình duyệt chỉ nói hoá đơn nào, hàng nào, bao nhiêu.
 */

export class YeuCauKhongHopLe extends Error {}

export type YeuCauBieuMau =
  | { mau: "de_nghi_thanh_toan" | "bien_ban_giao_nhan" | "doi_chieu_cong_no"; invoiceId: string }
  | {
      mau: "bao_gia";
      customerId?: string;
      customerName?: string;
      items: { productId: string; quantity: number }[];
      hieuLucDen?: string;
    };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function benKhach(customerId: string | null | undefined, ten: string): Promise<BrainDocumentParty> {
  const k = customerId ? await getCustomerById(customerId) : undefined;
  if (!k) return { ten };
  return { ten: k.name, dia_chi: k.address, ma_so_thue: k.taxCode, dien_thoai: k.phone };
}

export async function duLieuBieuMau(yc: YeuCauBieuMau): Promise<BrainDocumentRequest> {
  const cty = await getCompanySettings();
  const ben_lap = { ten: cty.name, dia_chi: cty.address, ma_so_thue: cty.taxCode, dien_thoai: cty.phone };

  if (yc.mau === "bao_gia") {
    const items = Array.isArray(yc.items) ? yc.items : [];
    if (
      items.length === 0 ||
      items.length > 500 ||
      !items.every((i) => UUID.test(i.productId) && Number.isFinite(i.quantity) && i.quantity > 0)
    ) {
      throw new YeuCauKhongHopLe("Chọn ít nhất một mặt hàng với số lượng lớn hơn 0.");
    }
    if (yc.customerId && !UUID.test(yc.customerId)) throw new YeuCauKhongHopLe("Khách hàng không hợp lệ.");
    const hang = await db
      .select()
      .from(products)
      .where(inArray(products.id, items.map((i) => i.productId)));
    const theoId = new Map(hang.map((p) => [p.id, p]));
    const dong = items.map((i) => {
      const p = theoId.get(i.productId);
      if (!p) throw new YeuCauKhongHopLe("Có mặt hàng không còn trong danh mục.");
      return {
        ten: p.name,
        don_vi: p.unit,
        so_luong: i.quantity,
        don_gia: p.price,
        thanh_tien: Math.round(p.price * i.quantity),
      };
    });
    return {
      mau: yc.mau,
      ben_lap,
      doi_tac: await benKhach(yc.customerId, String(yc.customerName ?? "").trim()),
      dong,
      hieu_luc_den: yc.hieuLucDen || null,
    };
  }

  if (!UUID.test(yc.invoiceId ?? "")) throw new YeuCauKhongHopLe("Hoá đơn không hợp lệ.");
  const ct = await getInvoiceDetail(yc.invoiceId);
  if (!ct) throw new YeuCauKhongHopLe("Không tìm thấy hoá đơn.");
  const { invoice } = ct;
  const doi_tac = await benKhach(invoice.customerId, invoice.customerName);

  if (yc.mau === "doi_chieu_cong_no") {
    // Mọi hoá đơn ĐANG THEO DÕI công nợ của cùng khách: theo mã khách, hoặc theo tên với khách vãng lai.
    const { items } = await listReceivables();
    const cung = items.filter((x) =>
      invoice.customerId
        ? x.customerId === invoice.customerId
        : !x.customerId && x.customerName === invoice.customerName,
    );
    if (cung.length === 0) {
      throw new YeuCauKhongHopLe("Khách này không còn hoá đơn có hạn nào chưa thu đủ.");
    }
    return {
      mau: yc.mau,
      ben_lap,
      doi_tac,
      hoa_don: cung.map((x) => ({
        so: x.invoiceId.slice(0, 8).toUpperCase(),
        ngay: ngayCuaVN(x.createdAt),
        tong: x.total,
        da_thu: x.paid,
      })),
    };
  }

  return {
    mau: yc.mau,
    ben_lap,
    doi_tac,
    dong: ct.items.map((d) => ({
      ten: d.productName,
      don_vi: d.unit,
      so_luong: d.quantity,
      don_gia: d.unitPrice,
      thanh_tien: d.lineTotal,
    })),
    tong: invoice.total,
    da_thu: ct.payments.reduce((s, p) => s + p.amount, 0),
    han_thanh_toan: invoice.dueDate ? ngayCuaVN(invoice.dueDate) : null,
  };
}
