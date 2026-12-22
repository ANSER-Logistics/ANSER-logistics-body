"use client";

import { useCallback, useEffect, useState } from "react";
import { RECEIVABLES_CHANGED } from "@/lib/receivablesEvents";
import { XIcon } from "@/components/dashboard/icons";
import NutBieuMau from "@/components/dashboard/NutBieuMau";
import ThanhToanHoaDon from "@/components/dashboard/ThanhToanHoaDon";
import type { InvoiceDetail } from "@/server/store/history";

const vnd = (n: number) => `${n.toLocaleString("vi-VN")}₫`;

/** Một hoá đơn: từng dòng hàng, giá lúc bán. Mở từ lịch sử bán hàng hoặc lịch sử kho. */
export default function ChiTietHoaDon({
  id,
  dong,
  khiDoi,
}: {
  id: string;
  dong: () => void;
  /** Gọi sau khi ghi thu hay đổi hạn, để bảng phía sau đọc lại. */
  khiDoi?: () => void;
}) {
  const [data, setData] = useState<InvoiceDetail | null>(null);
  const [loi, setLoi] = useState<string | null>(null);

  const tai = useCallback(async () => {
    setData(null);
    setLoi(null);
    try {
      const r = await fetch(`/api/sales/invoices/${id}`, { cache: "no-store" });
      const d = await r.json();
      if (r.ok) setData(d as InvoiceDetail);
      else setLoi(d.message ?? `Lỗi ${r.status}`);
    } catch (e) {
      setLoi(e instanceof Error ? e.message : String(e));
    }
  }, [id]);

  useEffect(() => {
    const t = setTimeout(tai, 0);
    return () => clearTimeout(t);
  }, [tai]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
      <div
        role="dialog"
        aria-label="Chi tiết hoá đơn"
        className="max-h-[85vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-white/[0.08] bg-zinc-950 p-6"
      >
        <div className="mb-5 flex items-center justify-between">
          <h2 className="text-lg font-bold">Chi tiết hoá đơn</h2>
          <button
            type="button"
            onClick={dong}
            aria-label="Đóng"
            className="rounded-lg p-1 text-zinc-400 hover:text-white"
          >
            <XIcon className="h-5 w-5" />
          </button>
        </div>

        {loi ? (
          <div role="alert" className="text-sm text-red-400">
            <p>{loi}</p>
            <button type="button" onClick={tai} className="mt-2 underline">
              Tải lại hoá đơn
            </button>
          </div>
        ) : null}
        {!data && !loi ? <p className="text-sm text-zinc-500">Đang tải…</p> : null}

        {data ? (
          <div className="space-y-4">
            <div className="text-sm">
              <p className="font-semibold text-white">{data.invoice.customerName}</p>
              <p className="break-all text-xs text-zinc-400">Mã tham chiếu: {data.invoice.id}</p>
              <p className="text-zinc-500">
                {new Date(data.invoice.createdAt).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" })}
                {data.invoice.note ? ` · ${data.invoice.note}` : ""}
              </p>
            </div>
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-white/[0.08] text-xs text-zinc-500 uppercase">
                  <th className="py-2 pr-3 font-medium">Mã</th>
                  <th className="py-2 pr-3 font-medium">Hàng hoá</th>
                  <th className="py-2 pr-3 text-right font-medium">Số lượng</th>
                  <th className="py-2 pr-3 text-right font-medium">Đơn giá</th>
                  <th className="py-2 text-right font-medium">Thành tiền</th>
                </tr>
              </thead>
              <tbody>
                {data.items.map((d) => (
                  <tr key={d.id} className="border-b border-white/[0.05]">
                    <td className="py-2 pr-3 font-mono text-xs text-zinc-500">{d.productCode ?? "—"}</td>
                    <td className="py-2 pr-3">{d.productName}</td>
                    <td className="py-2 pr-3 text-right text-zinc-400">
                      {d.quantity} {d.unit}
                    </td>
                    <td className="py-2 pr-3 text-right text-zinc-400">{vnd(d.unitPrice)}</td>
                    <td className="py-2 text-right">{vnd(d.lineTotal)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="flex justify-between text-sm">
              <span className="text-zinc-400">Tổng cộng</span>
              <span className="font-bold text-emerald-400">{vnd(data.invoice.total)}</span>
            </p>
            <div className="flex flex-wrap items-start gap-3">
              {data.invoice.dueDate ? (
                <NutBieuMau
                  nhan="Đề nghị thanh toán (.docx)"
                  yeuCau={() => ({ mau: "de_nghi_thanh_toan", invoiceId: data.invoice.id })}
                />
              ) : null}
              <NutBieuMau
                nhan="Biên bản giao nhận (.docx)"
                yeuCau={() => ({ mau: "bien_ban_giao_nhan", invoiceId: data.invoice.id })}
              />
              {data.invoice.dueDate ? (
                <NutBieuMau
                  nhan="Đối chiếu công nợ với khách (.docx)"
                  yeuCau={() => ({ mau: "doi_chieu_cong_no", invoiceId: data.invoice.id })}
                />
              ) : null}
            </div>
            <ThanhToanHoaDon
              key={`${data.invoice.id}-${data.payments.length}-${String(data.invoice.dueDate)}`}
              data={data}
              taiLai={async () => {
                window.dispatchEvent(new Event(RECEIVABLES_CHANGED));
                khiDoi?.();
                await tai();
              }}
            />
          </div>
        ) : null}
      </div>
    </div>
  );
}
