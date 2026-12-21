"use client";

import { useCallback, useEffect, useState } from "react";
import HoSoNghiaVu from "@/components/dashboard/HoSoNghiaVu";
import { lienKetAnToan } from "@/lib/lienKetAnToan";
import { docLoiBrain } from "@/lib/loiBrain";
import type { BrainObligation, BrainObligationProfile, BrainObligations } from "@/server/brain";

/**
 * Hạn nghĩa vụ sắp tới.
 *
 * Ba điều bắt buộc: dòng chưa được kế toán duyệt phải nói ra; chưa biết có áp
 * dụng thì hiện kèm câu hỏi, không giấu; hạn vừa qua vẫn hiện, vì phần mềm
 * không biết doanh nghiệp đã nộp hay chưa.
 */

// Hồ sơ nhớ trên trình duyệt này: tiện cho người xem, mất thì nhập lại.
const KHOA_NHO = "anser.hoSoNghiaVu.v1";

const ngayVN = (iso: string) => iso.slice(0, 10).split("-").reverse().join("/");
const vnd = (n: number) => `${n.toLocaleString("vi-VN")}₫`;

// Chỉ các khoá Brain nhận. Brain từ chối khoá lạ (422), nên hồ sơ nhớ từ một bản cũ hay bị sửa tay mà gửi nguyên thì người dùng
// bị lỗi mãi, không có cách tự gỡ.
const KHOA_HO_SO = [
  "ky_khai_thue",
  "loai_hinh",
  "tinh",
  "co_lao_dong",
  "dong_bhxh_hang_thang",
  "cho_thue_lai_lao_dong",
  "pccc",
  "co_giay_phep_moi_truong",
  "nop_phi_duong_bo_theo_nam",
  "dung_hoa_don_dien_tu",
  "ngay_bat_dau_nghi_tet",
  "tong_tai_san",
  "phuong_tien",
] as const;

function locKhoa(hoSo: object): BrainObligationProfile {
  const co = hoSo as Record<string, unknown>;
  return Object.fromEntries(KHOA_HO_SO.filter((k) => k in co).map((k) => [k, co[k]])) as BrainObligationProfile;
}

// Hồ sơ cũ có thể đúng tên trường nhưng sai kiểu, kể cả từng phần tử trong mảng.
function docHoSo(raw: object) {
  const h = locKhoa(raw);
  let loi = false;
  for (const key of KHOA_HO_SO) {
    const value = h[key];
    if (value === undefined) continue;
    let ok: boolean;
    if (key === "phuong_tien") {
      ok =
        Array.isArray(h.phuong_tien) &&
        h.phuong_tien.every(
          (x) =>
            x &&
            typeof x.ten === "string" &&
            [x.phu_hieu_het_han, x.kiem_dinh_het_han, x.bao_hiem_het_han].every(
              (d) => d == null || typeof d === "string",
            ),
        );
    } else if (key === "tong_tai_san") {
      ok =
        Array.isArray(h.tong_tai_san) &&
        h.tong_tai_san.every((x) => x && Number.isInteger(x.nam) && Number.isSafeInteger(x.so_tien) && x.so_tien >= 0);
    } else if (["ky_khai_thue", "loai_hinh", "pccc", "tinh", "ngay_bat_dau_nghi_tet"].includes(key)) {
      ok = value === null || typeof value === "string";
    } else ok = value === null || typeof value === "boolean";
    if (!ok) {
      delete h[key];
      loi = true;
    }
  }
  return { h, loi };
}

/** Bỏ khoá lạ và dòng xe chưa đặt tên (Brain từ chối tên rỗng, người dùng đang gõ dở). */
function guiDi(hoSo: BrainObligationProfile): BrainObligationProfile {
  const sach = locKhoa(hoSo);
  return { ...sach, phuong_tien: (sach.phuong_tien ?? []).filter((x) => typeof x?.ten === "string" && x.ten.trim()) };
}

function ConLai({ m }: { m: BrainObligation }) {
  if (m.tinh_trang === "da_qua") {
    return <span className="font-semibold text-red-400">đã qua {-m.con_ngay} ngày, kiểm đã làm chưa</span>;
  }
  if (m.tinh_trang === "hom_nay") return <span className="font-semibold text-red-400">hôm nay</span>;
  return (
    <span className={m.tinh_trang === "trong_7_ngay" ? "font-semibold text-amber-300" : "text-zinc-400"}>
      còn {m.con_ngay} ngày
    </span>
  );
}

function Dong({ m }: { m: BrainObligation }) {
  return (
    <li className="rounded-xl border border-white/[0.08] bg-black/20 p-4">
      <p className="flex flex-wrap items-baseline justify-between gap-2">
        <span className="text-sm font-semibold text-zinc-100">
          <span className="mr-2 text-sky-300">{ngayVN(m.han)}</span>
          {m.ten}
        </span>
        <span className="text-xs">
          <ConLai m={m} />
        </span>
      </p>
      <p className="mt-1 text-xs text-zinc-500">
        {m.ky}
        {m.nhac_tu ? ` · nên làm từ ${ngayVN(m.nhac_tu)}` : ""}
      </p>
      {m.so_tien_ca_nam !== undefined ? (
        <p className="mt-1 text-xs text-zinc-300">
          {m.so_tien_ca_nam === null
            ? "Số tiền: chưa biết"
            : `Cả năm ${vnd(m.so_tien_ca_nam)}` +
              (m.so_tien_toi_thieu_dot_nay ? `, đợt này tối thiểu ${vnd(m.so_tien_toi_thieu_dot_nay)}` : "")}
        </p>
      ) : null}
      {m.ap_dung === "chua_biet" ? (
        <p className="mt-1 text-xs text-amber-300/90">Chưa biết có áp dụng không.{m.cau_hoi ? ` ${m.cau_hoi}` : ""}</p>
      ) : null}
      {m.ghi_chu.map((g) => (
        <p key={g} className="mt-1 text-xs text-zinc-500">
          {g}
        </p>
      ))}
      {!m.lich_nghi_da_biet ? (
        <p className="mt-1 text-xs text-amber-300/80">Lịch nghỉ lễ giai đoạn này chưa chốt.</p>
      ) : null}
      <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-zinc-500">
        <a
          href={lienKetAnToan(m.nguon)}
          target="_blank"
          rel="noopener noreferrer"
          className="text-sky-400 hover:underline"
        >
          {m.can_cu}
        </a>
        <span>Nguồn: {m.bang_chung_nghia}</span>
        <span className={m.duyet === "da_duyet" ? "text-emerald-400" : "text-amber-300"}>
          {m.duyet === "da_duyet" ? `Đã duyệt: ${m.nguoi_duyet}` : "Cần kế toán xác nhận"}
        </span>
      </p>
    </li>
  );
}

export default function ObligationsPanel() {
  const [hoSo, setHoSo] = useState<BrainObligationProfile | null>(null);
  const [data, setData] = useState<BrainObligations | null>(null);
  const [loi, setLoi] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [moHoSo, setMoHoSo] = useState(false);
  const [soNgay, setSoNgay] = useState(60);

  const [canhBao, setCanhBao] = useState<string | null>(null);
  const tinh = useCallback(async (h: BrainObligationProfile, n: number, luu = false) => {
    setData(null);
    setLoi(null);
    setBusy(true);
    try {
      const r = await fetch("/api/ai/obligations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ hoSo: guiDi(h), soNgay: n }),
        cache: "no-store",
      });
      if (r.ok) {
        const result = (await r.json()) as BrainObligations;
        if (!Array.isArray(result?.muc) || !Array.isArray(result.can_bo_sung) || !Array.isArray(result.luu_y))
          throw new Error("Kết quả tính hạn không hợp lệ.");
        setData(result);
        if (luu) {
          try {
            window.localStorage.setItem(KHOA_NHO, JSON.stringify(locKhoa(h)));
            setCanhBao(null);
          } catch {
            setCanhBao("Đã tính hạn nhưng không lưu được hồ sơ trên trình duyệt này.");
          }
        }
        setLoi(null);
      } else {
        // Không giữ danh sách cũ: nó tính từ hồ sơ khác, dễ bị đọc nhầm là mới.
        setData(null);
        setLoi(await docLoiBrain(r, "dịch vụ tính hạn"));
      }
    } catch (e) {
      setData(null);
      setLoi(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }, []);

  useEffect(() => {
    const t = setTimeout(() => {
      let nho: BrainObligationProfile = {};
      try {
        const chu = window.localStorage.getItem(KHOA_NHO);
        const doc = chu ? JSON.parse(chu) : null;
        if (doc && typeof doc === "object" && !Array.isArray(doc)) {
          const checked = docHoSo(doc);
          nho = checked.h;
          if (checked.loi) setCanhBao("Một số trường đã lưu sai định dạng. Hãy kiểm tra lại hồ sơ trước khi lưu.");
        }
      } catch {
        // Cửa sổ ẩn danh hoặc dữ liệu hỏng: coi như chưa có hồ sơ.
      }
      setHoSo(nho);
      setMoHoSo(Object.keys(nho).length === 0);
      tinh(nho, 60);
    }, 0);
    return () => clearTimeout(t);
  }, [tinh]);

  const xoaHoSo = () => {
    try {
      window.localStorage.removeItem(KHOA_NHO);
    } catch {
      // Không xoá được ở bộ nhớ trình duyệt thì vẫn bỏ hồ sơ đang mở.
    }
    setCanhBao(null);
    setHoSo({});
    setMoHoSo(true);
    tinh({}, soNgay);
  };

  const daQua = data?.muc.filter((m) => m.tinh_trang === "da_qua") ?? [];
  const sapToi = data?.muc.filter((m) => m.tinh_trang !== "da_qua") ?? [];

  return (
    <div className="space-y-5">
      <section className="rounded-2xl border border-white/[0.08] bg-white/[0.02] p-4">
        <button
          type="button"
          onClick={() => setMoHoSo((v) => !v)}
          aria-expanded={moHoSo}
          className="text-sm font-semibold text-zinc-100"
        >
          Hồ sơ doanh nghiệp {moHoSo ? "▾" : "▸"}
        </button>
        <p className="mt-1 text-xs text-zinc-500">
          Điền càng đủ thì danh sách càng đúng. Hồ sơ chỉ nhớ trên trình duyệt này.
        </p>
        {moHoSo && hoSo ? (
          <div className="mt-4 space-y-4">
            <fieldset disabled={busy}>
              <HoSoNghiaVu hoSo={hoSo} doi={setHoSo} />
            </fieldset>
            <button
              type="button"
              onClick={() => tinh(hoSo, soNgay, true)}
              disabled={busy}
              className="rounded-lg bg-gradient-to-r from-violet-600 to-sky-500 px-4 py-2 text-xs font-semibold text-white disabled:opacity-40"
            >
              {busy ? "Đang tính…" : "Lưu và tính lại"}
            </button>
            <button
              type="button"
              onClick={xoaHoSo}
              disabled={busy}
              className="ml-3 text-xs text-zinc-500 hover:text-red-300"
            >
              Xoá hồ sơ đã nhớ
            </button>
          </div>
        ) : null}
      </section>

      <label className="flex items-center gap-2 text-xs text-zinc-400">
        Xem trước
        <select
          className="rounded-lg border border-white/[0.1] bg-black/30 px-2 py-1 text-zinc-100"
          disabled={busy || !hoSo}
          value={soNgay}
          onChange={(e) => {
            const n = Number(e.target.value);
            setSoNgay(n);
            if (hoSo) void tinh(hoSo, n);
          }}
        >
          {[30, 60, 120, 365].map((n) => (
            <option key={n} value={n}>
              {n} ngày
            </option>
          ))}
        </select>
        {data ? <span>tính từ {ngayVN(data.tinh_den)}</span> : null}
      </label>

      {canhBao && (
        <p role="alert" className="text-sm text-amber-300">
          {canhBao}
        </p>
      )}
      {loi ? (
        <p className="rounded-xl border border-red-500/25 bg-red-500/[0.07] p-4 text-sm text-red-300">
          Chưa tính được hạn: {loi}
          <button type="button" onClick={xoaHoSo} className="ml-3 text-xs font-semibold text-red-200 underline">
            Xoá hồ sơ đã nhớ và thử lại
          </button>
        </p>
      ) : null}
      {busy && !data ? <p className="text-sm text-zinc-500">Đang tính…</p> : null}

      {data ? (
        <>
          {data.can_bo_sung.length > 0 ? (
            <div className="rounded-xl border border-amber-500/25 bg-amber-500/[0.07] p-4 text-xs text-amber-200">
              <p className="font-semibold">Còn thiếu {data.can_bo_sung.length} thông tin trong hồ sơ:</p>
              <ul className="mt-1 space-y-0.5">
                {data.can_bo_sung.map((c) => (
                  <li key={c.truong}>• {c.cau_hoi}</li>
                ))}
              </ul>
            </div>
          ) : null}
          {daQua.length > 0 ? (
            <section className="space-y-2">
              <h2 className="text-sm font-semibold text-red-300">Vừa qua mốc ({daQua.length})</h2>
              <ul className="space-y-2">
                {daQua.map((m) => (
                  <Dong key={`${m.ma}-${m.ten}-${m.ky}`} m={m} />
                ))}
              </ul>
            </section>
          ) : null}
          <section className="space-y-2">
            <h2 className="text-sm font-semibold text-zinc-200">Sắp tới ({sapToi.length})</h2>
            {sapToi.length === 0 ? (
              <p className="text-sm text-zinc-400">
                Bảng không có hạn nào trong khoảng này. Điều đó không có nghĩa là không có nghĩa vụ.
              </p>
            ) : (
              <ul className="space-y-2">
                {sapToi.map((m) => (
                  <Dong key={`${m.ma}-${m.ten}-${m.ky}`} m={m} />
                ))}
              </ul>
            )}
          </section>
          <ul className="space-y-1 rounded-xl border border-white/[0.06] bg-white/[0.02] p-4 text-xs leading-relaxed text-zinc-500">
            {data.luu_y.map((x) => (
              <li key={x}>• {x}</li>
            ))}
          </ul>
        </>
      ) : null}
    </div>
  );
}
