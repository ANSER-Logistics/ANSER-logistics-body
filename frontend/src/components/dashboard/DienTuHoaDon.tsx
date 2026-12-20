"use client";

import { useState } from "react";
import { kiemMaSoThue } from "@/lib/maSoThue";
import type { BrainEinvoice, BrainEinvoiceParty } from "@/server/brain";

/**
 * Điền tên, mã số thuế, địa chỉ từ tệp XML hoá đơn điện tử.
 *
 * Không tra mã số thuế ở dịch vụ ngoài: thông tin lấy từ chính hoá đơn đã phát
 * hành. Chỉ tự điền ô đang trống; ô đã có giá trị khác thì người dùng bấm
 * "Thay" từng ô, không ghi đè im lặng.
 */

type O = "name" | "taxCode" | "address";
type Gia = Record<O, string>;

const NHAN: Record<O, string> = { name: "Tên", taxCode: "Mã số thuế", address: "Địa chỉ" };
const soGon = (s: string) => kiemMaSoThue(s).chuan ?? s.replace(/\s/g, "");
const tuBen = (b: BrainEinvoiceParty): Gia => ({ name: b.ten, taxCode: b.ma_so_thue, address: b.dia_chi });

export default function DienTuHoaDon({ dangCo, dien }: { dangCo: Gia; dien: (moi: Partial<Gia>) => void }) {
  const [hd, setHd] = useState<BrainEinvoice | null>(null);
  const [chon, setChon] = useState<Gia | null>(null);
  const [loi, setLoi] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const dung = (b: BrainEinvoiceParty) => {
    const gia = tuBen(b);
    setChon(gia);
    const trong: Partial<Gia> = {};
    for (const o of Object.keys(NHAN) as O[]) if (!dangCo[o].trim() && gia[o]) trong[o] = gia[o];
    dien(trong);
  };

  const doc = async (file: File) => {
    setBusy(true);
    setLoi(null);
    setHd(null);
    setChon(null);
    try {
      const form = new FormData();
      form.append("file", file, file.name);
      const r = await fetch("/api/ai/einvoice", { method: "POST", body: form });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) {
        setLoi(
          d.kind === "unreachable" || d.kind === "timeout"
            ? "Chưa nối được dịch vụ đọc hoá đơn."
            : (d.message ?? d.detail ?? d.error ?? `Lỗi ${r.status}`),
        );
        return;
      }
      setHd(d.ketQua as BrainEinvoice);
    } catch (e) {
      setLoi(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const cacBen: [string, BrainEinvoiceParty][] = hd
    ? [
        ["bên mua", hd.hoa_don.ben_mua],
        ["bên bán", hd.hoa_don.ben_ban],
      ]
    : [];
  // Đã gõ mã số thuế mà trùng một bên thì chỉ đưa bên đó.
  const daGo = dangCo.taxCode.trim() ? soGon(dangCo.taxCode) : "";
  const khop = cacBen.filter(([, b]) => daGo && soGon(b.ma_so_thue) === daGo);
  const hien = khop.length ? khop : cacBen;
  // Mã số thuế so ở dạng chuẩn hoá ("0101234567-001" và "0101234567001" là một); tên và địa chỉ so nguyên văn.
  const khac = chon
    ? (Object.keys(NHAN) as O[]).filter((o) => {
        if (!chon[o] || !dangCo[o].trim()) return false;
        return o === "taxCode" ? soGon(dangCo[o]) !== soGon(chon[o]) : dangCo[o].trim() !== chon[o];
      })
    : [];

  return (
    <div className="space-y-2 rounded-xl border border-white/[0.08] bg-black/20 p-3">
      <label className="block text-xs font-semibold text-zinc-400">
        Điền từ hoá đơn điện tử (tệp .xml)
        <input
          type="file"
          accept=".xml"
          disabled={busy}
          onChange={(e) => {
            const o = e.currentTarget;
            const f = o.files?.[0];
            // Xoá lựa chọn để chọn lại đúng tệp đó (sau một lần lỗi) vẫn đọc lại; không thì trình duyệt không báo thay đổi.
            o.value = "";
            if (f) doc(f);
          }}
          className="mt-1.5 block w-full text-xs font-normal text-zinc-400 file:mr-3 file:rounded-lg file:border-0 file:bg-white/[0.08] file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-zinc-200"
        />
      </label>
      {busy ? <p className="text-xs text-zinc-500">Đang đọc…</p> : null}
      {loi ? <p className="text-xs text-red-400">{loi}</p> : null}
      {hd ? (
        <>
          <p className="text-xs text-zinc-500">
            Hoá đơn số {hd.hoa_don.so || "?"} ngày {hd.hoa_don.ngay_lap || "?"}. Địa chỉ là địa chỉ ghi lúc lập hoá đơn.
          </p>
          {hien.map(([nhan, b]) => (
            <div key={nhan} className="flex items-start justify-between gap-3 text-xs">
              <span className="text-zinc-300">
                {b.ten || "không ghi tên"} · {b.ma_so_thue || "không ghi mã số thuế"}
                <span className="block text-zinc-500">{b.dia_chi || "không ghi địa chỉ"}</span>
              </span>
              <button
                type="button"
                onClick={() => dung(b)}
                className="shrink-0 font-semibold text-sky-400 hover:underline"
              >
                Dùng {nhan}
              </button>
            </div>
          ))}
        </>
      ) : null}
      {khac.map((o) => (
        <p key={o} className="flex items-start justify-between gap-3 text-xs text-amber-300">
          <span>
            {NHAN[o]} trên hoá đơn khác: {chon?.[o]}
          </span>
          <button
            type="button"
            onClick={() => chon && dien({ [o]: chon[o] })}
            className="shrink-0 font-semibold hover:underline"
          >
            Thay
          </button>
        </p>
      ))}
    </div>
  );
}
