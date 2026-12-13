"use client";

import { useState } from "react";
import { docLoiBrain } from "@/lib/loiBrain";
import type { BrainRenderedDocument } from "@/server/brain";
import type { YeuCauBieuMau } from "@/server/bieuMau";

/**
 * Nút tải một biểu mẫu Word. Chỗ thiếu dữ liệu được nói ngay dưới nút, để người
 * dùng không gửi đi một văn bản còn nhãn "chưa có".
 */
export default function NutBieuMau({
  nhan,
  yeuCau,
  khoa = false,
}: {
  nhan: string;
  yeuCau: () => YeuCauBieuMau;
  khoa?: boolean;
}) {
  const [busy, setBusy] = useState(false);
  const [loi, setLoi] = useState<string | null>(null);
  const [kq, setKq] = useState<BrainRenderedDocument | null>(null);

  const tai = async () => {
    setBusy(true);
    setLoi(null);
    setKq(null);
    try {
      const r = await fetch("/api/ai/document", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(yeuCau()),
      });
      if (!r.ok) {
        setLoi(await docLoiBrain(r, "dịch vụ tạo biểu mẫu"));
        return;
      }
      const tep = (await r.json()) as BrainRenderedDocument;
      const byte = Uint8Array.from(atob(tep.noi_dung_base64), (c) => c.charCodeAt(0));
      const url = URL.createObjectURL(
        new Blob([byte], { type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" }),
      );
      const a = document.createElement("a");
      a.href = url;
      a.download = tep.ten_tep;
      a.click();
      URL.revokeObjectURL(url);
      setKq(tep);
    } catch (e) {
      setLoi(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-1">
      <button
        type="button"
        onClick={tai}
        disabled={busy || khoa}
        className="rounded-xl border border-white/[0.12] bg-white/[0.04] px-3 py-2 text-xs font-semibold text-zinc-200 hover:bg-white/[0.08] disabled:cursor-not-allowed disabled:opacity-40"
      >
        {busy ? "Đang tạo…" : nhan}
      </button>
      {loi ? <p className="text-xs text-red-400">{loi}</p> : null}
      {kq ? (
        <div className="space-y-0.5 text-xs">
          {kq.thieu.length ? (
            <p className="text-amber-300">Còn thiếu (đã tô vàng trong tệp): {kq.thieu.join(", ")}.</p>
          ) : null}
          {/* Cảnh báo (phạm vi số liệu, dòng lệch) đứng trước và nổi hơn lưu ý chung. */}
          {kq.canh_bao.map((x) => (
            <p key={x} className="text-amber-300">
              {x}
            </p>
          ))}
          {kq.luu_y.map((x) => (
            <p key={x} className="text-zinc-500">
              {x}
            </p>
          ))}
        </div>
      ) : null}
    </div>
  );
}
