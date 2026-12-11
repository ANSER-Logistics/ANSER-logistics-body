import FindingList from "@/components/dashboard/FindingList";
import type { BrainRankedRate, BrainRateComparison } from "@/server/brain";

/** Kết quả so giá. "Chưa so được" và "bị loại" luôn hiện cạnh bảng xếp hạng. */

const vnd = (n: number | null) => (n === null ? "chưa biết" : `${n.toLocaleString("vi-VN")}₫`);
const TH = "px-4 py-2 font-medium";
const TD = "px-4 py-2 align-top";

function BangXep({ cac }: { cac: BrainRankedRate[] }) {
  return (
    <div className="overflow-x-auto rounded-2xl border border-white/[0.08] bg-white/[0.02]">
      <table className="w-full text-left text-sm">
        <thead>
          <tr className="border-b border-white/[0.08] text-xs text-zinc-500 uppercase">
            <th className={TH}>Hạng</th>
            <th className={TH}>Nhà xe</th>
            <th className={`${TH} text-right`}>Tổng trước thuế</th>
            <th className={`${TH} text-right`}>Cước</th>
            <th className={TH}>Phí lưu ca</th>
            <th className={TH}>Lấy từ</th>
          </tr>
        </thead>
        <tbody>
          {cac.map((m) => (
            <tr
              key={`${m.nha_xe}-${m.nguon}-${m.tong_truoc_thue}`}
              className="border-b border-white/[0.05] last:border-0"
            >
              <td className={TD}>{m.hang}</td>
              <td className={`${TD} font-medium text-zinc-100`}>{m.nha_xe}</td>
              <td className={`${TD} text-right font-semibold`}>{vnd(m.tong_truoc_thue)}</td>
              <td className={`${TD} text-right text-zinc-400`}>{vnd(m.cuoc_truoc_thue)}</td>
              <td className={`${TD} text-xs text-zinc-400`}>{m.cach_tinh_cho}</td>
              <td className={`${TD} text-xs text-zinc-500`}>
                {m.nguon}
                {m.ghi_chu ? <span className="block">{m.ghi_chu}</span> : null}
                {m.ghi_chu_tinh?.map((g) => (
                  <span key={g} className="block text-amber-300/80">
                    {g}
                  </span>
                ))}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function FreightRateResult({ kq }: { kq: BrainRateComparison }) {
  return (
    <div className="space-y-5">
      <p className="text-xs text-zinc-500">So cho ngày {kq.ngay_so.split("-").reverse().join("/")}.</p>
      {kq.so_dong_cung_tuyen === 0 ? (
        <p className="text-sm text-amber-300">
          Không có dòng nào đúng tuyến và tải trọng này. Kiểm lại tên địa danh trong bảng, hoặc khai ở ô “Địa danh coi
          là một”.
        </p>
      ) : null}
      <FindingList findings={kq.findings} />
      {kq.nhom.map((n) => (
        <section key={n.loai_thung} className="space-y-2">
          <h3 className="text-sm font-semibold text-zinc-200">Loại thùng: {n.loai_thung}</h3>
          {n.xep_hang.length ? (
            <BangXep cac={n.xep_hang} />
          ) : (
            <p className="text-sm text-zinc-500">Chưa nhà xe nào xếp hạng được.</p>
          )}
          {n.chua_so_duoc.length ? (
            <ul className="space-y-1.5">
              {n.chua_so_duoc.map((m) => (
                <li
                  key={`${m.nha_xe}-${m.nguon}`}
                  className="rounded-lg border border-amber-500/20 bg-amber-500/[0.05] px-3 py-2 text-sm"
                >
                  <span className="font-medium text-zinc-100">{m.nha_xe}</span>
                  <span className="text-amber-200/90"> chưa so được: {m.ly_do?.join("; ")}.</span>
                  <span className="block text-xs text-zinc-500">
                    Giá ghi trong bảng: {vnd(m.gia)} · {m.nguon}
                  </span>
                </li>
              ))}
            </ul>
          ) : null}
        </section>
      ))}
      {kq.bi_loai.length ? (
        <section className="space-y-1 text-xs text-zinc-500">
          <h3 className="text-sm font-semibold text-zinc-300">Dòng bị loại</h3>
          {kq.bi_loai.map((m) => (
            <p key={`${m.nha_xe}-${m.nguon}`}>
              {m.nha_xe} ({m.nguon}): {m.ly_do}.
            </p>
          ))}
        </section>
      ) : null}
      <ul className="space-y-1 rounded-xl border border-white/[0.06] bg-white/[0.02] p-4 text-xs leading-relaxed text-zinc-500">
        {kq.luu_y.map((x) => (
          <li key={x}>• {x}</li>
        ))}
      </ul>
    </div>
  );
}
