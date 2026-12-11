"use client";

import { useState } from "react";
import FindingList, { KhungTaiFile, O, TuChoiKiem } from "@/components/dashboard/FindingList";
import type { BrainEinvoice } from "@/server/brain";

/**
 * Hoá đơn XML → bản nháp. Số thiếu hiện "chưa có", không hiện 0. Bản nháp và
 * trạng thái "chưa kiểm chữ ký, chưa tra cổng thuế" phải luôn nhìn thấy.
 */

type Khop = {
  /** Vị trí dòng: ghép theo đây, không theo STT (tệp có thể ghi trùng STT). */
  viTri: number;
  stt: string;
  ten: string;
  trangThai: "exact_code" | "exact_name" | "none";
  lyDo: string;
  sanPham: { code: string; name: string; unit: string } | null;
};

type KetQua = {
  ketQua: BrainEinvoice;
  khop: Khop[];
  loiKhop: string | null;
  thieuMaSoThue: boolean;
};

const so = (n: number | null | undefined) => (n === null || n === undefined ? "chưa có" : n.toLocaleString("vi-VN"));
const CHIEU = { mua: "Mua vào", ban: "Bán ra" } as const;
const TH = "px-3 py-2 font-medium";
const TD = "px-3 py-2 align-top";

function KhopKho({ k }: { k: Khop | undefined }) {
  if (!k) return <span className="text-zinc-500">chưa khớp được</span>;
  if (!k.sanPham) return <span className="text-amber-300">Chưa khớp: {k.lyDo}</span>;
  return (
    <span>
      <span className="font-semibold text-emerald-400">{k.sanPham.code}</span>{" "}
      <span className="text-zinc-300">{k.sanPham.name}</span>
      <span className="block text-xs text-zinc-500">{k.lyDo}</span>
    </span>
  );
}

function BenHoaDon({ nhan, ben }: { nhan: string; ben: BrainEinvoice["hoa_don"]["ben_ban"] }) {
  return (
    <div className="rounded-xl border border-white/[0.06] bg-black/20 p-4 text-sm">
      <p className="text-xs text-zinc-500">{nhan}</p>
      <p className="mt-1 font-semibold text-zinc-100">{ben.ten || "không ghi"}</p>
      <p className="text-xs text-zinc-400">Mã số thuế: {ben.ma_so_thue || "không ghi"}</p>
    </div>
  );
}

export default function EinvoicePanel() {
  const [file, setFile] = useState<File | null>(null);
  const [data, setData] = useState<KetQua | null>(null);
  const [loi, setLoi] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const doc = async () => {
    if (!file) return;
    setBusy(true);
    setData(null);
    setLoi(null);
    try {
      const form = new FormData();
      form.append("file", file, file.name);
      const r = await fetch("/api/ai/einvoice", { method: "POST", body: form });
      const d = await r.json().catch(() => ({}));
      if (r.ok) setData(d as KetQua);
      else {
        let ly = d.message ?? d.detail ?? d.error ?? `Lỗi ${r.status}`;
        try {
          ly = JSON.parse(ly).detail ?? ly;
        } catch {
          // Không phải JSON thì giữ nguyên câu.
        }
        setLoi(d.kind === "unreachable" || d.kind === "timeout" ? "Chưa nối được dịch vụ đọc hoá đơn." : String(ly));
      }
    } catch (e) {
      setLoi(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const hd = data?.ketQua;
  const khopTheoViTri = new Map((data?.khop ?? []).map((k) => [k.viTri, k]));

  return (
    <div className="space-y-5">
      <KhungTaiFile
        nhan="Tệp XML của một hoá đơn"
        goiY="Tệp .xml tải từ phần mềm hoá đơn hoặc từ nhà cung cấp. Ảnh chụp và PDF chưa đọc được ở đây."
        file={file}
        onChon={(f) => {
          setFile(f);
          setData(null);
          setLoi(null);
        }}
        onChay={doc}
        busy={busy}
        nhanNut="Đọc hoá đơn"
        accept=".xml"
      />

      {loi ? <TuChoiKiem lyDo={loi} /> : null}

      {data && hd ? (
        <>
          {data.thieuMaSoThue ? (
            <p className="rounded-xl border border-amber-500/25 bg-amber-500/[0.07] p-4 text-sm text-amber-300">
              Chưa có mã số thuế công ty trong Cài đặt, nên chưa biết hoá đơn là mua vào hay bán ra.
            </p>
          ) : null}

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <O
              nhan={`Ký hiệu ${hd.hoa_don.ky_hieu || "?"}, ngày ${hd.hoa_don.ngay_lap || "?"}`}
              gia_tri={`Số ${hd.hoa_don.so || "?"}`}
            />
            <O nhan={hd.ly_do_chieu} gia_tri={hd.chieu ? CHIEU[hd.chieu] : "Chưa rõ chiều"} />
            <O nhan={`Tổng thanh toán (${hd.hoa_don.tien_te ?? "VND"})`} gia_tri={so(hd.hoa_don.tong_thanh_toan)} />
            <O
              nhan="Trạng thái trên cổng thuế: chưa tra"
              gia_tri={hd.hoa_don.co_chu_ky_nguoi_ban ? "Chữ ký: có, chưa kiểm" : "Không thấy chữ ký"}
              phu={hd.hoa_don.co_ma_co_quan_thue ? "Có mã cơ quan thuế" : "Không thấy mã cơ quan thuế"}
              tone={hd.hoa_don.co_chu_ky_nguoi_ban ? "text-zinc-100" : "text-amber-300"}
            />
          </div>
          <div className="grid gap-3 lg:grid-cols-2">
            <BenHoaDon nhan="Bên bán" ben={hd.hoa_don.ben_ban} />
            <BenHoaDon nhan="Bên mua" ben={hd.hoa_don.ben_mua} />
          </div>

          <section className="space-y-2">
            <h2 className="text-sm font-semibold text-zinc-200">Kiểm số học ({hd.findings.length} điểm cần xem)</h2>
            {hd.findings.length ? (
              <FindingList findings={hd.findings} />
            ) : (
              <p className="text-sm text-zinc-400">
                Các phép kiểm đã chạy không thấy lệch. Điều đó không chứng minh hoá đơn hợp lệ.
              </p>
            )}
          </section>

          {hd.nhap ? (
            <section className="space-y-3">
              <h2 className="text-sm font-semibold text-zinc-200">
                Bản nháp phiếu nhập{" "}
                <span className="rounded-md border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-xs text-amber-300">
                  chờ duyệt, chưa ghi vào kho
                </span>
              </h2>
              {hd.nhap.canh_bao.map((c) => (
                <p key={c} className="text-xs text-amber-200/80">
                  • {c}
                </p>
              ))}
              <div className="overflow-x-auto rounded-2xl border border-white/[0.08] bg-white/[0.02]">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-white/[0.08] text-xs text-zinc-500 uppercase">
                      <th className={TH}>Dòng</th>
                      <th className={TH}>Hàng trên hoá đơn</th>
                      <th className={TH}>Số lượng</th>
                      <th className={`${TH} text-right`}>Giá vốn đề xuất</th>
                      <th className={`${TH} text-right`}>Trước thuế</th>
                      <th className={TH}>Mã trong kho</th>
                    </tr>
                  </thead>
                  <tbody>
                    {hd.nhap.dong.map((d, i) => (
                      <tr key={`${d.stt}-${i}`} className="border-b border-white/[0.05] last:border-0">
                        <td className={TD}>{d.stt}</td>
                        <td className={TD}>
                          {d.ten}
                          <span className="block text-xs text-zinc-500">
                            {d.ma_ben_ban ? `Mã bên bán ${d.ma_ben_ban} · ` : ""}thuế {d.thue_suat || "không ghi"}
                          </span>
                          {d.ghi_chu.map((g) => (
                            <span key={g} className="block text-xs text-amber-300/90">
                              {g}
                            </span>
                          ))}
                        </td>
                        <td className={TD}>
                          {so(d.so_luong)} {d.don_vi}
                        </td>
                        <td className={`${TD} text-right`}>{so(d.don_gia_von)}</td>
                        <td className={`${TD} text-right`}>{so(d.thanh_tien_truoc_thue)}</td>
                        <td className={TD}>
                          <KhopKho k={khopTheoViTri.get(i)} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {hd.nhap.dong_bo_qua.map((b) => (
                <p key={`${b.stt}-${b.ten}`} className="text-xs text-zinc-500">
                  Dòng {b.stt} “{b.ten}” không đưa vào phiếu: {b.ly_do}.
                </p>
              ))}
            </section>
          ) : (
            <section className="space-y-3">
              <TuChoiKiem lyDo={hd.ly_do_khong_nhap ?? "Không lập được bản nháp."} />
              {data.khop.length ? (
                <ul className="space-y-1.5 text-sm">
                  {data.khop.map((k) => (
                    <li
                      key={`${k.viTri}-${k.stt}`}
                      className="rounded-lg border border-white/[0.06] bg-black/20 px-3 py-2"
                    >
                      Dòng {k.stt} “{k.ten}”: <KhopKho k={k} />
                    </li>
                  ))}
                </ul>
              ) : null}
            </section>
          )}

          {data.loiKhop ? <p className="text-xs text-red-300">Chưa khớp được mã trong kho: {data.loiKhop}</p> : null}

          <ul className="space-y-1 rounded-xl border border-white/[0.06] bg-white/[0.02] p-4 text-xs leading-relaxed text-zinc-500">
            {hd.luu_y.map((x) => (
              <li key={x}>• {x}</li>
            ))}
          </ul>
        </>
      ) : null}
    </div>
  );
}
