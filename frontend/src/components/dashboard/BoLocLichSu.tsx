"use client";

import { useCallback, useEffect, useState } from "react";
import { congNgay, ngayCuaVN } from "@/lib/ngayVN";

/** Phần dùng chung của hai bảng lịch sử: bộ lọc ngày và chữ, tải dữ liệu, chia trang. */

export type BoLoc = { tu: string; den: string; chu: string; trang: number };

export const MOI_TRANG = 50;

const O_NHAP = "rounded-xl border border-white/[0.08] bg-black/30 px-3 py-2 text-sm outline-none focus:border-sky-500";

function thang(lui: number): { tu: string; den: string } {
  const [n, t] = ngayCuaVN(new Date()).split("-").map(Number);
  const dau = new Date(Date.UTC(n, t - 1 - lui, 1)).toISOString().slice(0, 10);
  const sau = new Date(Date.UTC(n, t - lui, 1)).toISOString().slice(0, 10);
  return { tu: dau, den: congNgay(sau, -1) };
}

export function useLichSu<T extends { total: number; truncated: boolean }>(
  duong: string,
  them: Record<string, string>,
  khoaTaiLai: number,
) {
  const [saved, setLoc] = useState<BoLoc>({ tu: "", den: "", chu: "", trang: 1 });
  const [kho, setKho] = useState(them.warehouseIds);
  let loc = saved;
  if (kho !== them.warehouseIds) {
    setKho(them.warehouseIds);
    loc = { ...saved, trang: 1 };
    setLoc(loc);
  }
  const [data, setData] = useState<T | null>(null);
  const [loi, setLoi] = useState<string | null>(null);
  const [dangTai, setDangTai] = useState(true);
  const themChuoi = new URLSearchParams(them).toString();

  const tai = useCallback(
    async (signal: AbortSignal) => {
      const p = new URLSearchParams(themChuoi);
      p.set("page", String(loc.trang));
      p.set("pageSize", String(MOI_TRANG));
      if (loc.tu) p.set("from", loc.tu);
      if (loc.den) p.set("to", loc.den);
      if (loc.chu.trim()) p.set("q", loc.chu.trim());
      setDangTai(true);
      try {
        const r = await fetch(`${duong}?${p.toString()}`, { cache: "no-store", signal });
        const d = await r.json();
        if (signal.aborted) return;
        if (r.ok) {
          setData(d as T);
          setLoi(null);
        } else {
          // Không giữ bảng cũ: để nguyên là người dùng tưởng đó là kết quả của bộ lọc mới.
          setData(null);
          setLoi(d.message ?? `Lỗi ${r.status}`);
        }
      } catch (e) {
        if (signal.aborted) return;
        setData(null);
        setLoi(e instanceof Error ? e.message : String(e));
      } finally {
        if (!signal.aborted) setDangTai(false);
      }
    },
    [duong, themChuoi, loc],
  );

  useEffect(() => {
    const controller = new AbortController();
    const t = setTimeout(() => void tai(controller.signal), 250);
    return () => {
      clearTimeout(t);
      controller.abort();
    };
  }, [tai, khoaTaiLai]);

  /** Đổi bộ lọc thì về trang 1. */
  const doi = (moi: Partial<BoLoc>) => setLoc((cu) => ({ ...cu, trang: 1, ...moi }));

  return { loc, doi, data, loi, dangTai };
}

export function ThanhLoc({
  loc,
  doi,
  goiY,
  children,
}: {
  loc: BoLoc;
  doi: (m: Partial<BoLoc>) => void;
  goiY: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-end gap-3">
      <label className="flex flex-col gap-1 text-xs font-semibold text-zinc-400">
        Từ ngày
        <input type="date" value={loc.tu} onChange={(e) => doi({ tu: e.target.value })} className={O_NHAP} />
      </label>
      <label className="flex flex-col gap-1 text-xs font-semibold text-zinc-400">
        Đến ngày
        <input type="date" value={loc.den} onChange={(e) => doi({ den: e.target.value })} className={O_NHAP} />
      </label>
      {(
        [
          ["Tháng này", () => thang(0)],
          ["Tháng trước", () => thang(1)],
          ["Tất cả", () => ({ tu: "", den: "" })],
        ] as const
      ).map(([nhan, khoang]) => (
        <button
          key={nhan}
          type="button"
          onClick={() => doi(khoang())}
          className="rounded-xl border border-white/[0.08] px-3 py-2 text-xs font-semibold text-zinc-300 hover:bg-white/[0.05]"
        >
          {nhan}
        </button>
      ))}
      {children}
      <input
        value={loc.chu}
        onChange={(e) => doi({ chu: e.target.value })}
        placeholder={goiY}
        aria-label={goiY}
        className={`${O_NHAP} min-w-56 flex-1`}
      />
    </div>
  );
}

export function PhanTrang({
  loc,
  doi,
  tong,
  biCat,
}: {
  loc: BoLoc;
  doi: (m: Partial<BoLoc>) => void;
  tong: number;
  biCat: boolean;
}) {
  const soTrang = Math.max(1, Math.ceil(tong / MOI_TRANG));
  const nut = "rounded-lg border border-white/[0.08] px-3 py-1.5 text-xs font-semibold disabled:opacity-40";
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      {biCat ? (
        <p className="text-xs text-amber-300">
          Khoảng này có quá nhiều dòng, chỉ tra được phần mới nhất. Chọn khoảng ngày hẹp hơn.
        </p>
      ) : (
        <span />
      )}
      <div className="flex items-center gap-3">
        <button type="button" className={nut} disabled={loc.trang <= 1} onClick={() => doi({ trang: loc.trang - 1 })}>
          Trang trước
        </button>
        <span className="text-xs text-zinc-500">
          Trang {loc.trang}/{soTrang}
        </span>
        <button
          type="button"
          className={nut}
          disabled={loc.trang >= soTrang}
          onClick={() => doi({ trang: loc.trang + 1 })}
        >
          Trang sau
        </button>
      </div>
    </div>
  );
}
