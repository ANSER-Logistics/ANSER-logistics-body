"use client";

import { carrierKey } from "@/lib/carrierKey";
import { useState } from "react";
import FindingList, { TuChoiKiem } from "@/components/dashboard/FindingList";
import FreightRateResult from "@/components/dashboard/FreightRateResult";
import { useFreightComparison } from "@/components/dashboard/useFreightComparison";
import { docSoGio } from "@/lib/soGio.mjs";
import type { BrainRateComparison, BrainRateImport } from "@/server/brain";

/**
 * Hai bước: nạp bảng giá từng nhà xe, rồi so một tuyến.
 *
 * Điều bảng không ghi (thuế, đơn vị, giờ một ca) thì người dùng khai cho cả
 * tệp; để "Chưa rõ" thì Brain không xếp hạng dòng đó — không đoán hộ.
 */

const O_NHAP =
  "w-full rounded-lg border border-white/[0.1] bg-black/30 px-3 py-2 text-sm text-zinc-100 focus:border-sky-500 focus:outline-none";
const NUT =
  "rounded-lg bg-gradient-to-r from-violet-600 to-sky-500 px-4 py-2 text-xs font-semibold text-white disabled:cursor-not-allowed disabled:opacity-40";

type Tep = BrainRateImport & { ten: string; nhaXe: string };

const KHAI_TRONG = { carrier: "", don_vi: "", thue: "", gio_ca: "", gio_mien_phi: "" };

async function docLoi(r: Response): Promise<string> {
  const d = await r.json().catch(() => ({}));
  if (d.kind === "unreachable" || d.kind === "timeout") return "Chưa nối được dịch vụ so giá.";
  let ly = d.detail ?? d.error ?? `Lỗi ${r.status}`;
  try {
    const x = JSON.parse(ly).detail;
    ly = typeof x === "string" ? x : "Có ô nhập không hợp lệ.";
  } catch {
    // Không phải JSON thì giữ nguyên câu.
  }
  return String(ly);
}

export default function FreightRatePanel() {
  const [tep, setTep] = useState<File | null>(null);
  const [khai, setKhai] = useState(KHAI_TRONG);
  const [daNap, setDaNap] = useState<Tep[]>([]);
  const [hoi, setHoi] = useState({
    diem_di: "",
    diem_den: "",
    tai_trong: "",
    loai_thung: "",
    don_vi: "chuyen",
    gio_cho: "0",
    ngay: "",
    biDanh: "",
  });
  const { kq, startComparison, clearComparison } = useFreightComparison();
  const [loi, setLoi] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  function invalidateComparison() {
    clearComparison();
    setLoi(null);
  }
  function changeQuery(next: typeof hoi) {
    invalidateComparison();
    setHoi(next);
  }

  const dong = daNap.flatMap((t) => t.dong);
  const diaDanh = (truong: "diem_di" | "diem_den") => [...new Set(dong.map((d) => d[truong]))].sort();

  const nap = async () => {
    if (!tep) return;
    // Hai ô giờ gõ được "8,5". Có chữ mà không ra số thì báo, không bỏ qua rồi nạp như chưa khai.
    const gio: Record<string, string> = {};
    for (const [k, nhan, toiDa] of [
      ["gio_ca", "Một ca lưu xe dài", 48],
      ["gio_mien_phi", "Số giờ chờ miễn phí", 240],
    ] as const) {
      if (!khai[k].trim()) continue;
      const n = docSoGio(khai[k], toiDa);
      if (n === null) {
        setLoi(`${nhan} phải là số giờ từ 0 trở lên (ví dụ 8 hoặc 8,5), hoặc để trống nếu chưa biết.`);
        return;
      }
      gio[k] = String(n);
    }
    setBusy(true);
    setLoi(null);
    try {
      const form = new FormData();
      form.append("file", tep, tep.name);
      for (const [k, v] of Object.entries({ ...khai, ...gio })) if (v) form.append(k, v);
      const r = await fetch("/api/ai/freight-rates", { method: "POST", body: form });
      if (!r.ok) {
        setLoi(await docLoi(r));
        return;
      }
      const d = (await r.json()) as BrainRateImport;
      const nhaXe = carrierKey(khai.carrier, d.dong);
      if (!d.ok || !nhaXe) {
        setLoi(d.ly_do || "Chưa xác định được nhà xe. Điền tên nhà xe rồi nạp lại.");
        return;
      }
      setDaNap((cu) => [
        ...cu.filter((t) => !(t.ten === tep.name && t.nhaXe === nhaXe)),
        { ...d, ten: tep.name, nhaXe },
      ]);
      clearComparison();
    } catch (e) {
      setLoi(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const so = async () => {
    const request = startComparison();
    // Không điền 0 khi không đọc được: 0 giờ chờ là "không tốn phí lưu ca" và làm bảng xếp hạng sai mà không báo.
    const gioCho = docSoGio(hoi.gio_cho);
    if (gioCho === null) {
      setLoi("Số giờ chờ phải là số từ 0 trở lên, ví dụ 13 hoặc 13,5. Nhập 0 nếu không chờ.");
      return;
    }
    setBusy(true);
    setLoi(null);
    try {
      const biDanh: Record<string, string> = {};
      for (const d of hoi.biDanh.split("\n")) {
        const [a, b] = d.split("=").map((x) => x.trim());
        if (a && b) biDanh[a] = b;
      }
      const r = await fetch("/api/ai/freight-rates", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          dong,
          diem_di: hoi.diem_di,
          diem_den: hoi.diem_den,
          tai_trong: hoi.tai_trong,
          loai_thung: hoi.loai_thung,
          don_vi: hoi.don_vi,
          gio_cho: gioCho,
          ...(hoi.ngay ? { ngay: hoi.ngay } : {}),
          bi_danh: biDanh,
        }),
      });
      if (!r.ok) {
        const error = await docLoi(r);
        if (request.isCurrent()) setLoi(error);
        return;
      }
      const result: BrainRateComparison = await r.json();
      request.complete(result);
    } catch (e) {
      if (request.isCurrent()) setLoi(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const oChu = (nhan: string, truong: keyof typeof hoi, them: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <label className="space-y-1 text-xs text-zinc-400">
      {nhan}
      <input
        className={O_NHAP}
        value={hoi[truong]}
        onChange={(e) => changeQuery({ ...hoi, [truong]: e.target.value })}
        {...them}
      />
    </label>
  );

  return (
    <div className="space-y-5">
      <section className="space-y-4 rounded-2xl border border-white/[0.08] bg-white/[0.02] p-5">
        <h2 className="text-sm font-semibold text-zinc-200">1. Nạp bảng giá của từng nhà xe</h2>
        <input
          type="file"
          accept=".xlsx"
          aria-label="Tệp bảng giá"
          onChange={(e) => setTep(e.target.files?.[0] ?? null)}
          className="block w-full max-w-sm text-xs text-zinc-400 file:mr-3 file:rounded-lg file:border-0 file:bg-white/[0.08] file:px-3 file:py-2 file:text-xs file:font-semibold file:text-zinc-200"
        />
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <label className="space-y-1 text-xs text-zinc-400">
            Tên nhà xe (nếu bảng không ghi)
            <input
              className={O_NHAP}
              maxLength={100}
              value={khai.carrier}
              onChange={(e) => setKhai({ ...khai, carrier: e.target.value })}
            />
          </label>
          <label className="space-y-1 text-xs text-zinc-400">
            Giá tính theo
            <select
              className={O_NHAP}
              value={khai.don_vi}
              onChange={(e) => setKhai({ ...khai, don_vi: e.target.value })}
            >
              <option value="">Chưa rõ</option>
              <option value="chuyen">Một chuyến</option>
              <option value="tan">Một tấn</option>
              <option value="km">Một km</option>
            </select>
          </label>
          <label className="space-y-1 text-xs text-zinc-400">
            Thuế GTGT
            <select className={O_NHAP} value={khai.thue} onChange={(e) => setKhai({ ...khai, thue: e.target.value })}>
              <option value="">Chưa rõ</option>
              <option value="chua_gom">Giá chưa gồm thuế</option>
              <option value="gom_8">Đã gồm 8%</option>
              <option value="gom_10">Đã gồm 10%</option>
            </select>
          </label>
          <label className="space-y-1 text-xs text-zinc-400">
            Một ca lưu xe dài (giờ)
            <input
              className={O_NHAP}
              inputMode="decimal"
              value={khai.gio_ca}
              onChange={(e) => setKhai({ ...khai, gio_ca: e.target.value })}
            />
          </label>
          <label className="space-y-1 text-xs text-zinc-400">
            Số giờ chờ miễn phí
            <input
              className={O_NHAP}
              inputMode="decimal"
              value={khai.gio_mien_phi}
              onChange={(e) => setKhai({ ...khai, gio_mien_phi: e.target.value })}
            />
          </label>
        </div>
        <button type="button" className={NUT} disabled={!tep || busy} onClick={nap}>
          {busy ? "Đang xử lý…" : "Nạp bảng giá"}
        </button>
      </section>

      {loi ? <TuChoiKiem lyDo={loi} /> : null}

      {daNap.map((t) => (
        <section
          key={JSON.stringify([t.ten, t.nhaXe, t.ok])}
          className="space-y-2 rounded-xl border border-white/[0.08] bg-black/20 p-4"
        >
          <p className="flex flex-wrap items-center justify-between gap-2 text-sm">
            <span className="font-semibold text-zinc-100">
              {t.ten} · {t.nhaXe}
            </span>
            <span className={t.ok ? "text-zinc-400" : "text-amber-300"}>
              {t.ok ? `${t.dong.length} dòng giá` : t.ly_do}
            </span>
            <button
              type="button"
              className="text-xs text-zinc-500 hover:text-red-300"
              onClick={() => {
                setDaNap((cu) => cu.filter((x) => x !== t));
                invalidateComparison();
              }}
            >
              Bỏ tệp
            </button>
          </p>
          {t.findings.length ? (
            <details>
              <summary className="cursor-pointer text-xs text-amber-300">{t.findings.length} chỗ đọc chưa chắc</summary>
              <div className="mt-2">
                <FindingList findings={t.findings.slice(0, 50)} />
              </div>
            </details>
          ) : null}
        </section>
      ))}

      {dong.length ? (
        <section className="space-y-4 rounded-2xl border border-white/[0.08] bg-white/[0.02] p-5">
          <h2 className="text-sm font-semibold text-zinc-200">2. So một tuyến ({dong.length} dòng giá đã nạp)</h2>
          <datalist id="diem-di">
            {diaDanh("diem_di").map((x) => (
              <option key={x} value={x} />
            ))}
          </datalist>
          <datalist id="diem-den">
            {diaDanh("diem_den").map((x) => (
              <option key={x} value={x} />
            ))}
          </datalist>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {oChu("Điểm đi", "diem_di", { list: "diem-di" })}
            {oChu("Điểm đến", "diem_den", { list: "diem-den" })}
            {oChu("Tải trọng hoặc cỡ container", "tai_trong", { placeholder: "5 tấn, 1T25, cont 20" })}
            {oChu("Loại thùng (bỏ trống để xem mọi loại)", "loai_thung")}
            <label className="space-y-1 text-xs text-zinc-400">
              So giá tính theo
              <select
                className={O_NHAP}
                value={hoi.don_vi}
                onChange={(e) => changeQuery({ ...hoi, don_vi: e.target.value })}
              >
                <option value="chuyen">Một chuyến</option>
                <option value="tan">Một tấn</option>
                <option value="km">Một km</option>
              </select>
            </label>
            {oChu("Số giờ chờ dự kiến", "gio_cho", { inputMode: "decimal" })}
            {oChu("Ngày áp dụng (trống là hôm nay)", "ngay", { type: "date" })}
          </div>
          <label className="block space-y-1 text-xs text-zinc-400">
            Địa danh coi là một (mỗi dòng: tên trong bảng = tên khi so)
            <textarea
              className={O_NHAP}
              rows={2}
              value={hoi.biDanh}
              onChange={(e) => changeQuery({ ...hoi, biDanh: e.target.value })}
            />
          </label>
          <button
            type="button"
            className={NUT}
            disabled={busy || !hoi.diem_di.trim() || !hoi.diem_den.trim() || !hoi.tai_trong.trim()}
            onClick={so}
          >
            So giá
          </button>
        </section>
      ) : null}

      {kq ? <FreightRateResult kq={kq} /> : null}
    </div>
  );
}
