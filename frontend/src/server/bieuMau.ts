import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import { ngayCuaVN } from "@/lib/ngayVN";
import { salesLineTotal, validSalesQuantity } from "@/lib/salesQuantity";
import type { BrainDocumentParty, BrainDocumentRequest } from "@/server/brain";
import { db } from "@/server/db/client";
import { products, salesInvoices } from "@/server/db/schema";
import { getCustomerById } from "@/server/store/customers";
import { getInvoiceDetail } from "@/server/store/history";
import { listReceivables } from "@/server/store/receivables";
import { getCompanySettings } from "@/server/store/settings";

/**
 * Gom dữ liệu cho một biểu mẫu. Đơn giá từ trình duyệt chỉ dùng để đối chiếu.
 * Đơn giá và thành tiền gửi Brain lấy từ dữ liệu của hệ thống.
 */

export class BaoGiaDaDoi extends Error {}
export class YeuCauKhongHopLe extends Error {}

export type YeuCauBieuMau =
  | { mau: "de_nghi_thanh_toan" | "bien_ban_giao_nhan" | "doi_chieu_cong_no"; invoiceId: string }
  | {
      mau: "bao_gia";
      customerId?: string;
      customerName?: string;
      items: { productId: string; quantity: number; expectedUnitPrice: number }[];
      hieuLucDen?: string;
    };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const vnd = (n: number) => `${n.toLocaleString("vi-VN")}₫`;

/** Giờ:phút:giây theo giờ Việt Nam: đúng thứ người dùng thấy ở danh sách hoá đơn (ứng dụng chưa có số hoá đơn riêng). */
const gioCuaVN = (t: Date) => new Date(t.getTime() + 7 * 3_600_000).toISOString().slice(11, 19);
const nhanHoaDon = (t: Date) => `Bán lúc ${gioCuaVN(t)}`;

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
      !items.every(
        (i) =>
          typeof i === "object" &&
          i !== null &&
          typeof i.productId === "string" &&
          UUID.test(i.productId) &&
          typeof i.quantity === "number" &&
          validSalesQuantity(i.quantity),
      )
    ) {
      throw new YeuCauKhongHopLe("Chọn ít nhất một mặt hàng với số lượng dương, tối đa 3 chữ số thập phân.");
    }
    if (items.some((i) => !Number.isSafeInteger(i.expectedUnitPrice) || i.expectedUnitPrice < 0))
      throw new YeuCauKhongHopLe("Thiếu hoặc sai đơn giá đã xem. Hãy tải lại trang bán hàng.");
    if (yc.customerId && !UUID.test(yc.customerId)) throw new YeuCauKhongHopLe("Khách hàng không hợp lệ.");
    const hang = await db
      .select()
      .from(products)
      .where(
        inArray(
          products.id,
          items.map((i) => i.productId),
        ),
      );
    const theoId = new Map(hang.map((p) => [p.id, p]));
    const dong = items.map((i) => {
      const p = theoId.get(i.productId);
      if (!p) throw new YeuCauKhongHopLe("Có mặt hàng không còn trong danh mục.");
      if (p.price !== i.expectedUnitPrice)
        throw new BaoGiaDaDoi(
          "Giá của " + p.name + " đã đổi. Hãy tải lại trang và kiểm tra giá trước khi tải báo giá.",
        );
      return {
        ten: p.name,
        don_vi: p.unit,
        so_luong: i.quantity,
        don_gia: p.price,
        // Cùng hàm với hoá đơn, để báo giá và hoá đơn không lệch 1₫.
        thanh_tien: salesLineTotal(p.price, i.quantity),
      };
    });
    const doi_tac = await benKhach(yc.customerId, yc.customerId ? "" : String(yc.customerName ?? "").trim());
    if (yc.customerId && !doi_tac.ten?.trim())
      throw new BaoGiaDaDoi("Không còn hồ sơ khách hàng hợp lệ. Hãy tải lại trang và chọn lại khách.");
    return {
      mau: yc.mau,
      ben_lap,
      doi_tac,
      dong,
      hieu_luc_den: yc.hieuLucDen || null,
    };
  }

  if (!UUID.test(yc.invoiceId ?? "")) throw new YeuCauKhongHopLe("Hoá đơn không hợp lệ.");
  const ct = await getInvoiceDetail(yc.invoiceId);
  if (!ct) throw new YeuCauKhongHopLe("Không tìm thấy hoá đơn.");
  const { invoice } = ct;
  if (
    !invoice.dueDate &&
    (yc.mau === "de_nghi_thanh_toan" || (yc.mau === "doi_chieu_cong_no" && !invoice.customerId))
  ) {
    throw new YeuCauKhongHopLe("Hoá đơn chưa theo dõi công nợ. Hãy xác nhận hạn thanh toán trước khi lập biểu mẫu.");
  }
  const doi_tac = await benKhach(invoice.customerId, invoice.customerName);

  if (yc.mau === "doi_chieu_cong_no") {
    // Khách KHÔNG có hồ sơ (vãng lai, hoặc hồ sơ đã bị xoá) không có gì nối các hoá đơn lại với nhau: hai người cùng ghi "Khách lẻ"
    // là hai người. Chỉ lấy đúng hoá đơn đang mở, không gộp theo tên.
    if (!invoice.customerId) {
      return {
        mau: yc.mau,
        ben_lap,
        doi_tac,
        hoa_don: [
          {
            so: nhanHoaDon(invoice.createdAt),
            ngay: ngayCuaVN(invoice.createdAt),
            tong: invoice.total,
            da_thu: ct.payments.reduce((s, p) => s + p.amount, 0),
          },
        ],
        ghi_chu: [
          "Khách không có hồ sơ trong hệ thống, nên biên bản chỉ gồm hoá đơn này. Tạo hồ sơ khách để đối chiếu nhiều hoá đơn.",
        ],
      };
    }

    // Mọi hoá đơn ĐANG THEO DÕI công nợ của cùng khách (có hạn, còn nợ).
    const { items } = await listReceivables();
    const cung = items.filter((x) => x.customerId === invoice.customerId);
    if (cung.length === 0) {
      throw new YeuCauKhongHopLe("Khách này không còn hoá đơn có hạn nào chưa thu đủ.");
    }

    // Hai phần KHÔNG nằm trong bảng, nên biên bản phải nói ra: khách ký một số thấp hơn thực tế là sai sổ.
    const ghi_chu: string[] = [];
    const khach = await getCustomerById(invoice.customerId);
    if (khach?.openingDebt && khach.openingDebt > 0) {
      ghi_chu.push(
        `Chưa gồm nợ đầu kỳ ${vnd(khach.openingDebt)} ghi ở hồ sơ khách (không có hạn, chưa trừ khoản đã thu).`,
      );
    }
    const [chuaHan] = await db
      .select({ n: sql<number>`count(*)::integer` })
      .from(salesInvoices)
      .where(and(eq(salesInvoices.customerId, invoice.customerId), isNull(salesInvoices.dueDate)));
    if (chuaHan?.n) {
      ghi_chu.push(`Chưa gồm ${chuaHan.n} hoá đơn không đặt hạn thanh toán: chưa biết hoá đơn đó còn nợ hay không.`);
    }
    return {
      mau: yc.mau,
      ben_lap,
      doi_tac,
      hoa_don: cung.map((x) => ({
        so: `${nhanHoaDon(x.createdAt)} · ${x.invoiceId}`,
        ngay: ngayCuaVN(x.createdAt),
        tong: x.total,
        da_thu: x.paid,
      })),
      ghi_chu,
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
