"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import ChiTietHoaDon from "@/components/dashboard/ChiTietHoaDon";
import { O } from "@/components/dashboard/FindingList";
import type { Receivables } from "@/server/store/receivables";

const vnd = (n: number) => `${n.toLocaleString("vi-VN")}₫`;
const ngayVN = (iso: string) => iso.slice(0, 10).split("-").reverse().join("/");

function Han({ conNgay }: { conNgay: number }) {
  if (conNgay < 0) return <span className="font-semibold text-red-400">quá hạn {-conNgay} ngày</span>;
  if (conNgay === 0) return <span className="font-semibold text-amber-300">đến hạn hôm nay</span>;
  return <span className={conNgay <= 7 ? "text-amber-300" : "text-zinc-400"}>còn {conNgay} ngày</span>;
}

export default function ReceivablesPanel() {
  const [data, setData] = useState<Receivables | null>(null);
  const [loi, setLoi] = useState<string | null>(null);
  const [chon, setChon] = useState<string | null>(null);

  const latest = useRef(0);
  const tai = useCallback(async () => {
    const id = ++latest.current;
    try {
      const r = await fetch("/api/receivables", { cache: "no-store" });
      const d = await r.json();
      if (id !== latest.current) return;
      if (r.ok) {
        setData(d as Receivables);
        setLoi(null);
      } else {
        setData(null);
        setLoi(d.message ?? `Lỗi ${r.status}`);
      }
    } catch (e) {
      if (id !== latest.current) return;
      setData(null);
      setLoi(e instanceof Error ? e.message : String(e));
    }
  }, []);

  useEffect(() => {
    const t = setTimeout(tai, 0);
    return () => clearTimeout(t);
  }, [tai]);

  if (loi) return <p className="text-sm text-red-400">{loi}</p>;
  if (!data) return <p className="text-sm text-zinc-500">Đang tải…</p>;
  const s = data.summary;

  return (
    <div className="space-y-5">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <O nhan="Còn phải thu (có hạn)" gia_tri={vnd(s.all.amount)} phu={`${s.all.count} hoá đơn`} />
        <O nhan="Đã quá hạn" gia_tri={vnd(s.overdue.amount)} phu={`${s.overdue.count} hoá đơn`} tone="text-red-400" />
        <O
          nhan="Đến hạn trong 7 ngày"
          gia_tri={vnd(s.dueSoon.amount)}
          phu={`${s.dueSoon.count} hoá đơn`}
          tone="text-amber-300"
        />
        <O
          nhan="Nợ đầu kỳ (không có hạn)"
          gia_tri={data.openingDebt.count ? vnd(data.openingDebt.amount) : "chưa có"}
          phu={data.openingDebt.count ? `${data.openingDebt.count} khách, chưa trừ khoản đã thu` : undefined}
        />
      </div>

      <div className="overflow-hidden rounded-2xl border border-white/[0.08] bg-white/[0.02]">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-white/[0.08] text-xs text-zinc-500 uppercase">
                <th className="px-5 py-3 font-medium">Khách hàng</th>
                <th className="px-5 py-3 font-medium">Ngày bán</th>
                <th className="px-5 py-3 font-medium">Hạn trả</th>
                <th className="px-5 py-3 font-medium">Tình trạng</th>
                <th className="px-5 py-3 text-right font-medium">Tổng</th>
                <th className="px-5 py-3 text-right font-medium">Đã thu</th>
                <th className="px-5 py-3 text-right font-medium">Còn nợ</th>
                <th className="px-5 py-3 font-medium" />
              </tr>
            </thead>
            <tbody>
              {data.items.length === 0 && (
                <tr>
                  <td colSpan={8} className="px-5 py-8 text-center text-zinc-500">
                    Không có hoá đơn có hạn nào còn nợ. Hoá đơn không đặt hạn thì không được theo dõi ở đây.
                  </td>
                </tr>
              )}
              {data.items.map((x) => (
                <tr key={x.invoiceId} className="border-b border-white/[0.05] last:border-0">
                  <td className="px-5 py-3 font-medium">{x.customerName}</td>
                  <td className="px-5 py-3 text-zinc-500">
                    {new Date(x.createdAt).toLocaleDateString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" })}
                  </td>
                  <td className="px-5 py-3 text-zinc-300">{ngayVN(x.dueDate)}</td>
                  <td className="px-5 py-3">
                    <Han conNgay={x.daysLeft} />
                  </td>
                  <td className="px-5 py-3 text-right text-zinc-400">{vnd(x.total)}</td>
                  <td className="px-5 py-3 text-right text-zinc-400">{vnd(x.paid)}</td>
                  <td className="px-5 py-3 text-right font-semibold">{vnd(x.remaining)}</td>
                  <td className="px-5 py-3 text-right">
                    <button
                      type="button"
                      onClick={() => setChon(x.invoiceId)}
                      className="text-xs font-semibold text-sky-400 hover:underline"
                    >
                      Thu tiền
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {data.noDueDate.count > 0 ? (
        <p className="text-xs leading-relaxed text-zinc-500">
          {data.noDueDate.count.toLocaleString("vi-VN")} hoá đơn chưa đặt hạn thanh toán nên chưa xác định được là còn
          nợ hay không, và không nằm trong các số ở trên. Muốn theo dõi khoản nào thì mở hoá đơn đó ở trang Bán hàng và
          đặt hạn.
        </p>
      ) : null}

      {chon ? <ChiTietHoaDon id={chon} dong={() => setChon(null)} khiDoi={tai} /> : null}
    </div>
  );
}
