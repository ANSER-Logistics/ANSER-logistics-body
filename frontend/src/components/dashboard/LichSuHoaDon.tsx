"use client";

import { useState } from "react";
import { PhanTrang, ThanhLoc, useLichSu } from "@/components/dashboard/BoLocLichSu";
import ChiTietHoaDon from "@/components/dashboard/ChiTietHoaDon";
import type { searchInvoices } from "@/server/store/history";

type Ketqua = Awaited<ReturnType<typeof searchInvoices>>;

const vnd = (n: number) => `${n.toLocaleString("vi-VN")}₫`;

export default function LichSuHoaDon({ khoaTaiLai }: { khoaTaiLai: number }) {
  const [chon, setChon] = useState<string | null>(null);
  const { loc, doi, data, loi, dangTai } = useLichSu<Ketqua>("/api/sales/invoices", {}, khoaTaiLai);

  return (
    <section className="flex flex-col gap-4">
      <h2 className="text-lg font-bold">Lịch sử hoá đơn</h2>
      <ThanhLoc loc={loc} doi={doi} goiY="Tìm theo khách, mã hoặc tên hàng, ghi chú" />

      {loi ? <p className="text-sm text-red-400">{loi}</p> : null}
      <p className="text-xs text-zinc-500">
        {dangTai
          ? "Đang tải…"
          : data
            ? `${data.total.toLocaleString("vi-VN")} hoá đơn khớp bộ lọc, tổng ${vnd(data.sum)}`
            : ""}
      </p>

      <div className="overflow-hidden rounded-2xl border border-white/[0.08] bg-white/[0.02]">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-white/[0.08] text-xs text-zinc-500 uppercase">
                <th className="px-5 py-3 font-medium">Thời gian</th>
                <th className="px-5 py-3 font-medium">Khách hàng</th>
                <th className="px-5 py-3 font-medium">Ghi chú</th>
                <th className="px-5 py-3 text-right font-medium">Tổng tiền</th>
                <th className="px-5 py-3 font-medium" />
              </tr>
            </thead>
            <tbody>
              {data && data.invoices.length === 0 && (
                <tr>
                  <td colSpan={5} className="px-5 py-8 text-center text-zinc-500">
                    Không có hoá đơn nào khớp bộ lọc.
                  </td>
                </tr>
              )}
              {data?.invoices.map((h) => (
                <tr key={h.id} className="border-b border-white/[0.05] last:border-0">
                  <td className="px-5 py-3 text-zinc-500">
                    {new Date(h.createdAt).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" })}
                  </td>
                  <td className="px-5 py-3 font-medium">{h.customerName}</td>
                  <td className="px-5 py-3 text-zinc-400">{h.note || "—"}</td>
                  <td className="px-5 py-3 text-right text-emerald-400">{vnd(h.total)}</td>
                  <td className="px-5 py-3 text-right">
                    <button
                      type="button"
                      onClick={() => setChon(h.id)}
                      className="text-xs font-semibold text-sky-400 hover:underline"
                    >
                      Xem
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {data ? <PhanTrang loc={loc} doi={doi} tong={data.total} biCat={data.truncated} /> : null}
      {chon ? <ChiTietHoaDon id={chon} dong={() => setChon(null)} /> : null}
    </section>
  );
}
