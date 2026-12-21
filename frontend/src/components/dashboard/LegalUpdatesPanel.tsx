"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { lienKetAnToan } from "@/lib/lienKetAnToan";
import type { BrainLegalDocument, BrainLegalUpdates } from "@/server/brain";

/**
 * Văn bản pháp luật mới.
 *
 * Ba điều bắt buộc, vì sai thì người dùng tin mình đã biết hết trong khi chưa:
 *
 *  1. Luôn hiện "kiểm lần cuối lúc", và kêu khi đã lâu chưa kiểm hoặc lần kiểm
 *     mới nhất bị lỗi (danh sách đang xem khi đó là của lần trước).
 *  2. Nguồn đọc không tin được phải hiện đỏ kèm lý do. Danh sách trống KHÔNG có
 *     nghĩa là không có quy định mới.
 *  3. Ngày hiệu lực chưa đọc được thì nói là chưa đọc được, không để trống.
 */

/** Trang đang mở thì tự kiểm lại sau ngần này. */
const TU_KIEM_MS = 30 * 60_000;
/** Quá ngần này kể từ lần kiểm cuối thì cảnh báo. */
const QUA_HAN_MS = 6 * 60 * 60_000;

const ngayVN = (iso: string) => iso.slice(0, 10).split("-").reverse().join("/");
const gioVN = (iso: string) => `${iso.slice(11, 16)} ngày ${ngayVN(iso)}`;

/** Số ngày từ hôm nay (giờ máy người xem) tới ngày `iso`. */
function soNgayNua(iso: string, bayGio: number): number {
  const homNay = new Date(bayGio);
  homNay.setHours(0, 0, 0, 0);
  const [n, t, d] = iso.split("-").map(Number);
  return Math.round((new Date(n, t - 1, d).getTime() - homNay.getTime()) / 86_400_000);
}

function HieuLuc({ v, bayGio }: { v: BrainLegalDocument; bayGio: number }) {
  if (!v.ngay_hieu_luc) {
    return (
      <span className="text-xs text-amber-300/80">
        {v.trang_thai_hieu_luc === "chua_doc"
          ? "Chưa đọc được ngày hiệu lực — mở văn bản"
          : "Ngày hiệu lực: mở văn bản"}
      </span>
    );
  }
  const con = soNgayNua(v.ngay_hieu_luc, bayGio);
  return (
    <span className="text-xs text-zinc-300">
      Hiệu lực {ngayVN(v.ngay_hieu_luc)}
      <span className={con > 0 ? " text-sky-300" : " text-red-300"}>
        {con > 0 ? ` · còn ${con} ngày` : " · đã đến ngày hiệu lực"}
      </span>
    </span>
  );
}

export default function LegalUpdatesPanel() {
  const [data, setData] = useState<BrainLegalUpdates | null>(null);
  const [loi, setLoi] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [chiLienQuan, setChiLienQuan] = useState(true);
  const [bayGio, setBayGio] = useState(0);

  const checking = useRef(false);
  const latest = useRef<number | null>(null);

  const kiem = useCallback(async (lamMoi: boolean) => {
    // Bộ hẹn giờ vẫn chạy khi người dùng bấm Kiểm ngay.
    if (checking.current) return;
    checking.current = true;
    setBusy(true);
    try {
      const r = await fetch("/api/ai/legal-updates", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ lamMoi }),
        cache: "no-store",
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) {
        // Lỗi nối giữa hai máy chủ mang địa chỉ nội bộ: khách chỉ cần biết là chưa kiểm được.
        const noiHong = d.kind === "unreachable" || d.kind === "timeout" || d.kind === "not_configured";
        setLoi(noiHong ? "chưa nối được dịch vụ đọc văn bản." : (d.detail ?? d.error ?? `Lỗi ${r.status}`));
        return;
      }
      const time = Date.parse(d.kiem_luc);
      if (!Number.isFinite(time) || !Array.isArray(d.van_ban) || !Array.isArray(d.nguon) || !Array.isArray(d.luu_y)) {
        setLoi("Dữ liệu kiểm tra không hợp lệ.");
        return;
      }
      if (latest.current !== null && time < latest.current) {
        setLoi("Dịch vụ trả về bản cũ hơn.");
        return;
      }
      latest.current = time;
      setData(d as BrainLegalUpdates);
      setLoi(null);
    } catch (e) {
      setLoi(e instanceof Error ? e.message : String(e));
    } finally {
      checking.current = false;
      setBayGio(Date.now());
      setBusy(false);
    }
  }, []);

  useEffect(() => {
    const dau = setTimeout(() => kiem(false), 0);
    const dinhKy = setInterval(() => kiem(false), TU_KIEM_MS);
    // Đồng hồ riêng: máy ngủ hay mất mạng thì cảnh báo "đã lâu chưa kiểm" vẫn phải hiện.
    const dongHo = setInterval(() => setBayGio(Date.now()), 60_000);
    return () => {
      clearTimeout(dau);
      clearInterval(dinhKy);
      clearInterval(dongHo);
    };
  }, [kiem]);

  const quaHan = data !== null && bayGio - Date.parse(data.kiem_luc) > QUA_HAN_MS;
  // Đang xem kết quả cũ thì không ô nguồn nào được trông như vừa kiểm tốt.
  const ketQuaCu = loi !== null || quaHan;
  const lienQuan = data?.van_ban.filter((v) => v.co_the_lien_quan) ?? [];
  const hien = chiLienQuan ? lienQuan : (data?.van_ban ?? []);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-zinc-300">
          {data ? (
            <>
              Kiểm lần cuối lúc <strong className="text-white">{gioVN(data.kiem_luc)}</strong>
              {data.tu_bo_nho_dem ? <span className="text-zinc-500"> (kết quả vừa đọc)</span> : null}
            </>
          ) : busy ? (
            "Đang đọc các nguồn…"
          ) : (
            "Chưa kiểm được lần nào."
          )}
        </p>
        <button
          type="button"
          onClick={() => kiem(true)}
          disabled={busy}
          className="rounded-lg bg-gradient-to-r from-violet-600 to-sky-500 px-4 py-2 text-xs font-semibold text-white disabled:cursor-not-allowed disabled:opacity-40"
        >
          {busy ? "Đang kiểm…" : "Kiểm ngay"}
        </button>
      </div>

      {loi ? (
        <p className="rounded-xl border border-red-500/25 bg-red-500/[0.07] p-4 text-sm text-red-300">
          Lần kiểm này không thành công: {loi}
          {data ? ` Danh sách bên dưới là của lần kiểm lúc ${gioVN(data.kiem_luc)}.` : ""}
        </p>
      ) : null}

      {quaHan ? (
        <p className="rounded-xl border border-amber-500/25 bg-amber-500/[0.07] p-4 text-sm text-amber-300">
          Đã quá 6 giờ chưa kiểm được lần mới. Bấm “Kiểm ngay” trước khi dựa vào danh sách này.
        </p>
      ) : null}

      {data ? (
        <>
          <ul className="grid gap-3 lg:grid-cols-2">
            {data.nguon.map((n) => (
              <li
                key={n.ma}
                className={`rounded-xl border p-4 ${
                  n.ok ? "border-white/[0.08] bg-black/20" : "border-red-500/30 bg-red-500/[0.07]"
                }`}
              >
                <p className="flex items-center justify-between gap-3 text-sm font-semibold text-zinc-100">
                  <a href={lienKetAnToan(n.url)} target="_blank" rel="noopener noreferrer" className="hover:underline">
                    {n.ten}
                  </a>
                  <span className={!n.ok ? "text-red-300" : ketQuaCu ? "text-amber-300" : "text-emerald-400"}>
                    {!n.ok ? "Chưa tin được" : ketQuaCu ? "Theo lần kiểm trước" : "Đọc được"}
                  </span>
                </p>
                <p className="mt-1 text-xs text-zinc-500">
                  {n.moi_nhat ? `Văn bản mới nhất ký ngày ${ngayVN(n.moi_nhat)}` : "Không có dữ liệu"}
                  {!n.ok && n.doc_tot_luc ? ` · đọc tốt lần cuối ${gioVN(n.doc_tot_luc)}` : ""}
                  {n.du_lieu_cu ? " · đang hiện danh sách cũ" : ""}
                </p>
                {n.loi.map((x) => (
                  <p key={x} className="mt-1 text-xs text-red-300">
                    {x}
                  </p>
                ))}
              </li>
            ))}
          </ul>

          <div className="flex gap-2 border-b border-white/[0.08]">
            {(
              [
                [true, `Có thể liên quan (${lienQuan.length})`],
                [false, `Tất cả (${data.van_ban.length})`],
              ] as const
            ).map(([gia, nhan]) => (
              <button
                key={nhan}
                type="button"
                onClick={() => setChiLienQuan(gia)}
                className={`px-4 py-2.5 text-sm font-semibold transition-colors ${
                  chiLienQuan === gia ? "border-b-2 border-sky-500 text-white" : "text-zinc-500 hover:text-zinc-300"
                }`}
              >
                {nhan}
              </button>
            ))}
          </div>

          {hien.length === 0 ? (
            <p className="text-sm text-zinc-400">
              Không có văn bản nào trong mục này ở lần kiểm này. Điều đó không có nghĩa là không có quy định mới.
            </p>
          ) : (
            <ul className="space-y-2">
              {hien.map((v) => (
                <li key={v.khoa} className="rounded-xl border border-white/[0.08] bg-black/20 p-4">
                  <p className="flex flex-wrap items-center justify-between gap-2">
                    <a
                      href={lienKetAnToan(v.url)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-sm font-semibold text-sky-300 hover:underline"
                    >
                      {v.so_hieu}
                    </a>
                    <span className="text-xs text-zinc-500">Ký ngày {ngayVN(v.ngay_ban_hanh)}</span>
                  </p>
                  <p className="mt-1 text-sm leading-relaxed text-zinc-300">{v.trich_yeu}</p>
                  <p className="mt-1.5">
                    <HieuLuc v={v} bayGio={bayGio} />
                  </p>
                  {v.han_can_ra_lai?.length ? (
                    <p className="mt-1.5 text-xs text-amber-300">
                      Tiêu đề nhắc tới căn cứ của: {v.han_can_ra_lai.join("; ")}. Cần rà lại các hạn này.
                    </p>
                  ) : null}
                </li>
              ))}
            </ul>
          )}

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
