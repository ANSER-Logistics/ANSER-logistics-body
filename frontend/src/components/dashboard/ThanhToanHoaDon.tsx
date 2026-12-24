"use client";

import { createSender } from "@/lib/createSender";
import { FormEvent, useState } from "react";
import { ngayCuaVN } from "@/lib/ngayVN";
import type { InvoiceDetail } from "@/server/store/history";

const vnd = (n: number) => `${n.toLocaleString("vi-VN")}₫`;
const ngayVN = (iso: string) => iso.slice(0, 10).split("-").reverse().join("/");
const CACH: Record<string, string> = { cash: "Tiền mặt", bank_transfer: "Chuyển khoản", other: "Khác" };
const O_NHAP = "rounded-xl border border-white/[0.08] bg-black/30 px-3 py-2 text-sm outline-none focus:border-sky-500";

/** Hạn thanh toán, sổ thu và form ghi thu của một hoá đơn. */
export default function ThanhToanHoaDon({
  data,
  taiLai,
}: {
  data: InvoiceDetail & { canEditDueDate?: boolean };
  taiLai: () => Promise<void>;
}) {
  const { invoice, payments } = data;
  const daThu = payments.reduce((s, p) => s + p.amount, 0);
  const conNo = invoice.total - daThu;
  const han = invoice.dueDate ? ngayCuaVN(invoice.dueDate) : "";

  const [soTien, setSoTien] = useState("");
  const [cach, setCach] = useState("bank_transfer");
  const [ghiChu, setGhiChu] = useState("");
  const [hanMoi, setHanMoi] = useState(han);
  const [loi, setLoi] = useState<string | null>(null);
  const [dangGhi, setDangGhi] = useState(false);

  const [send] = useState(createSender);

  async function gui(duong: string, method: string, than: unknown) {
    setDangGhi(true);
    setLoi(null);
    try {
      const { response: r, recorded } = await send(duong, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(than),
      });
      const d = await r.json().catch(() => ({}));
      if (!recorded) {
        setLoi(d.message ?? `Lỗi ${r.status}`);
        return false;
      }
      await taiLai();
      return true;
    } catch (e) {
      setLoi(e instanceof Error ? e.message : String(e));
      return false;
    } finally {
      setDangGhi(false);
    }
  }

  async function ghiThu(e: FormEvent) {
    e.preventDefault();
    const ok = await gui(`/api/sales/invoices/${invoice.id}/payments`, "POST", {
      amount: Number(soTien),
      method: cach,
      note: ghiChu || undefined,
    });
    if (ok) {
      setSoTien("");
      setGhiChu("");
    }
  }

  return (
    <div className="space-y-3 border-t border-white/[0.08] pt-4 text-sm">
      <p className="flex justify-between">
        <span className="text-zinc-400">Hạn thanh toán</span>
        <span>{han ? ngayVN(han) : "chưa đặt (không theo dõi công nợ)"}</span>
      </p>
      {data.canEditDueDate ? (
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="date"
            aria-label="Đặt hạn thanh toán"
            min={ngayCuaVN(invoice.createdAt)}
            value={hanMoi}
            onChange={(e) => setHanMoi(e.target.value)}
            className={O_NHAP}
          />
          <button
            type="button"
            disabled={dangGhi || hanMoi === han}
            onClick={() =>
              gui(`/api/sales/invoices/${invoice.id}`, "PATCH", {
                dueDate: hanMoi || null,
                expectedDueDate: han || null,
              })
            }
            className="rounded-lg border border-white/[0.08] px-3 py-2 text-xs font-semibold disabled:opacity-40"
          >
            Lưu hạn
          </button>
        </div>
      ) : null}

      {payments.length ? (
        <ul className="space-y-1">
          {payments.map((p) => (
            <li key={p.id} className="flex justify-between text-zinc-400">
              <span>
                {ngayVN(ngayCuaVN(p.paidAt))} · {CACH[p.method ?? "other"] ?? p.method}
                {p.note ? ` · ${p.note}` : ""}
              </span>
              <span>{vnd(p.amount)}</span>
            </li>
          ))}
        </ul>
      ) : null}
      <p className="flex justify-between">
        <span className="text-zinc-400">{han ? "Còn nợ" : "Chưa ghi thu"}</span>
        <span className="font-bold text-white">{vnd(conNo)}</span>
      </p>

      {conNo > 0 ? (
        <form onSubmit={ghiThu} className="flex flex-wrap items-center gap-2">
          <input
            required
            type="number"
            min={1}
            max={conNo}
            step={1}
            aria-label="Số tiền thu"
            placeholder="Số tiền thu (đồng)"
            value={soTien}
            onChange={(e) => setSoTien(e.target.value)}
            className={`${O_NHAP} w-44`}
          />
          <select aria-label="Cách thu" value={cach} onChange={(e) => setCach(e.target.value)} className={O_NHAP}>
            {Object.entries(CACH).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
          <input
            aria-label="Ghi chú thu tiền"
            placeholder="Ghi chú"
            value={ghiChu}
            onChange={(e) => setGhiChu(e.target.value)}
            className={`${O_NHAP} min-w-32 flex-1`}
          />
          <button
            type="submit"
            disabled={dangGhi}
            className="rounded-lg bg-white px-3 py-2 text-xs font-bold text-black disabled:opacity-60"
          >
            Ghi thu
          </button>
        </form>
      ) : null}
      {loi ? <p className="text-red-400">{loi}</p> : null}
    </div>
  );
}
