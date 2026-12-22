"use client";

import { useState } from "react";
import { PhanTrang, ThanhLoc, useLichSu } from "@/components/dashboard/BoLocLichSu";
import ChiTietHoaDon from "@/components/dashboard/ChiTietHoaDon";
import type { searchTransactions } from "@/server/store/history";

type Ketqua = Awaited<ReturnType<typeof searchTransactions>>;

const LOAI: Record<string, { nhan: string; mau: string }> = {
  import: { nhan: "Nhập", mau: "bg-sky-500/15 text-sky-400" },
  export: { nhan: "Xuất", mau: "bg-violet-500/15 text-violet-400" },
  adjustment: { nhan: "Điều chỉnh", mau: "bg-amber-500/15 text-amber-400" },
  transfer: { nhan: "Chuyển kho", mau: "bg-zinc-500/15 text-zinc-300" },
};

const so = (n: number) => n.toLocaleString("vi-VN");

export default function LichSuPhieu({ warehouseIds, khoaTaiLai }: { warehouseIds: string[]; khoaTaiLai: number }) {
  const [loai, setLoai] = useState("");
  const [hoaDon, setHoaDon] = useState<string | null>(null);
  const { loc, doi, data, loi, dangTai } = useLichSu<Ketqua>(
    "/api/inventory/transactions",
    { warehouseIds: [...warehouseIds].sort().join(","), ...(loai ? { type: loai } : {}) },
    khoaTaiLai,
  );

  return (
    <div className="flex flex-col gap-4">
      <ThanhLoc loc={loc} doi={doi} goiY="Tìm theo mã, tên hàng, đối tác, ghi chú">
        <label className="flex flex-col gap-1 text-xs font-semibold text-zinc-400">
          Loại phiếu
          <select
            value={loai}
            onChange={(e) => {
              setLoai(e.target.value);
              doi({});
            }}
            className="rounded-xl border border-white/[0.08] bg-black/30 px-3 py-2 text-sm outline-none focus:border-sky-500"
          >
            <option value="">Mọi loại</option>
            {Object.entries(LOAI).map(([k, v]) => (
              <option key={k} value={k}>
                {v.nhan}
              </option>
            ))}
          </select>
        </label>
      </ThanhLoc>

      {loi ? <p className="text-sm text-red-400">{loi}</p> : null}
      <p className="text-xs text-zinc-500">
        {dangTai ? "Đang tải…" : data ? `${so(data.total)} dòng phiếu khớp bộ lọc` : ""}
      </p>

      <div className="overflow-hidden rounded-2xl border border-white/[0.08] bg-white/[0.02]">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-white/[0.08] text-xs text-zinc-500 uppercase">
                <th className="px-5 py-3 font-medium">Loại</th>
                <th className="px-5 py-3 font-medium">Sản phẩm</th>
                <th className="px-5 py-3 font-medium">Kho</th>
                <th className="px-5 py-3 font-medium">Số lượng</th>
                <th className="px-5 py-3 font-medium">Đơn giá vốn</th>
                <th className="px-5 py-3 font-medium">Đối tác</th>
                <th className="px-5 py-3 font-medium">Thời gian</th>
              </tr>
            </thead>
            <tbody>
              {data && data.transactions.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-5 py-8 text-center text-zinc-500">
                    Không có phiếu nào khớp bộ lọc.
                  </td>
                </tr>
              )}
              {data?.transactions.map((t) => (
                <tr key={t.id} className="border-b border-white/[0.05] last:border-0">
                  <td className="px-5 py-3">
                    <span
                      className={`rounded-full px-2.5 py-1 text-xs font-semibold ${(LOAI[t.type] ?? LOAI.transfer).mau}`}
                    >
                      {LOAI[t.type]?.nhan ?? t.type}
                    </span>
                  </td>
                  <td className="px-5 py-3">
                    <span className="font-mono text-xs text-zinc-500">{t.productCode}</span> {t.productName}
                  </td>
                  <td className="px-5 py-3 text-zinc-400">{t.warehouseName}</td>
                  {/* Số CÓ DẤU: phiếu điều chỉnh có thể tăng hoặc giảm. */}
                  <td className="px-5 py-3 text-zinc-300">
                    {t.quantity > 0 ? "+" : ""}
                    {so(t.quantity)}
                  </td>
                  <td className="px-5 py-3 text-zinc-400">
                    {t.unitCost === null ? <span className="text-zinc-600">—</span> : `${so(t.unitCost)} ₫`}
                  </td>
                  <td className="px-5 py-3 text-zinc-400">
                    {t.counterparty || "—"}
                    {t.sourceType === "sale" && t.sourceId ? (
                      <button
                        type="button"
                        onClick={() => setHoaDon(t.sourceId)}
                        className="ml-2 text-xs font-semibold text-sky-400 hover:underline"
                      >
                        xem hoá đơn
                      </button>
                    ) : null}
                  </td>
                  <td className="px-5 py-3 text-zinc-500">
                    {new Date(t.createdAt).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" })}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {data ? <PhanTrang loc={loc} doi={doi} tong={data.total} biCat={data.truncated} /> : null}
      {hoaDon ? <ChiTietHoaDon id={hoaDon} dong={() => setHoaDon(null)} /> : null}
    </div>
  );
}
