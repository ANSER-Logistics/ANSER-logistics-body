"use client";

import { useEffect, useRef, useState } from "react";
import {
  MAX_TOTAL_BYTES,
  PARTS,
  megabytes,
  pollHealthReport,
  totalBytes,
  unusedFiles,
  type ChosenFiles,
  type HealthReportResult,
  type PartName,
} from "@/lib/healthReport";

/**
 * Khám sổ kho (Body#267): chọn tệp, chờ, đọc báo cáo, nộp lại phiếu đếm đã điền.
 * Tệp và báo cáo chỉ nằm trong bộ nhớ trình duyệt, đóng trang là mất.
 */

const XLSX = ".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
const BOX = "rounded-2xl border border-white/[0.08] bg-white/[0.02] p-5";
const INPUT =
  "block w-full text-sm text-zinc-400 file:mr-4 file:rounded-xl file:border-0 file:bg-white/[0.08] file:px-4 file:py-2.5 file:text-sm file:font-semibold file:text-white hover:file:bg-white/[0.12]";
const TEXT = "w-full rounded-xl border border-white/[0.08] bg-black/30 px-3 py-2 text-sm text-white";
const PRIMARY = "rounded-xl bg-white px-5 py-2.5 text-sm font-bold text-black disabled:opacity-50";
const SECONDARY = "rounded-xl bg-white/[0.08] px-4 py-2.5 text-sm font-semibold text-white hover:bg-white/[0.14]";

type Phase = { kind: "idle" } | { kind: "working"; step: "sending" | "waiting" } | { kind: "done" };

function download(name: string, base64: string, type: string) {
  const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
  const url = URL.createObjectURL(new Blob([bytes], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}

function Message({ title, text }: { title: string; text: string }) {
  const [copied, setCopied] = useState(false);
  if (!text) return null;
  return (
    <div className={BOX}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="text-sm font-bold">{title}</h3>
        <button
          type="button"
          className={SECONDARY}
          onClick={async () => {
            await navigator.clipboard.writeText(text);
            setCopied(true);
          }}
        >
          {copied ? "Đã chép" : "Sao chép"}
        </button>
      </div>
      <p className="mt-3 text-sm whitespace-pre-line text-zinc-300">{text}</p>
    </div>
  );
}

export default function HealthReportPanel() {
  const [files, setFiles] = useState<ChosenFiles>({});
  const [companyName, setCompanyName] = useState("");
  const [reportDate, setReportDate] = useState("");
  const [documentsUntil, setDocumentsUntil] = useState("");
  const [codesToCount, setCodesToCount] = useState("");
  const [phase, setPhase] = useState<Phase>({ kind: "idle" });
  const [error, setError] = useState<string | null>(null);
  const [report, setReport] = useState<{ result: HealthReportResult; files: ChosenFiles } | null>(null);
  const abort = useRef<AbortController | null>(null);

  useEffect(() => () => abort.current?.abort(), []);

  const total = totalBytes(files);
  const tooBig = total > MAX_TOTAL_BYTES;
  const busy = phase.kind === "working";

  function choose(part: PartName, file: File | undefined) {
    setFiles((current) => {
      const next = { ...current };
      if (file) next[part] = file;
      else delete next[part];
      return next;
    });
    setError(null);
  }

  async function submit(chosen: ChosenFiles) {
    if (totalBytes(chosen) > MAX_TOTAL_BYTES) {
      setError(`Các tệp nặng tổng cộng ${megabytes(totalBytes(chosen))} MB, tối đa 5 MB.`);
      return;
    }
    abort.current?.abort();
    const controller = new AbortController();
    abort.current = controller;
    setError(null);
    setPhase({ kind: "working", step: "sending" });

    const form = new FormData();
    for (const [part, file] of Object.entries(chosen)) form.append(part, file);
    const fields = {
      company_name: companyName,
      report_date: reportDate,
      documents_until: documentsUntil,
      codes_to_count: codesToCount,
    };
    for (const [name, value] of Object.entries(fields)) if (value.trim()) form.append(name, value.trim());

    const fail = (message: string) => {
      setError(message);
      setPhase(report ? { kind: "done" } : { kind: "idle" });
    };

    try {
      const res = await fetch("/api/ai/health-report", { method: "POST", body: form, signal: controller.signal });
      const data = await res.json().catch(() => ({}));
      if (res.status !== 202) {
        // 413 từ tầng máy chủ web không phải JSON nên không có `message`.
        fail(data.message ?? (res.status === 413 ? "Tệp quá lớn." : `Lỗi ${res.status}`));
        return;
      }

      setPhase({ kind: "working", step: "waiting" });
      const outcome = await pollHealthReport(data.taskId, {
        pollAfterS: data.pollAfterS,
        expiresAfterS: data.expiresAfterS,
        signal: controller.signal,
      });
      if (outcome.kind === "aborted") return;
      if (outcome.kind !== "done") {
        fail(outcome.message);
        return;
      }
      setReport({ result: outcome.result, files: chosen });
      setPhase({ kind: "done" });
    } catch {
      if (!controller.signal.aborted) fail("Không gửi được. Kiểm tra mạng rồi thử lại.");
    }
  }

  const result = report?.result;
  const unused = unusedFiles(result?.tep_khong_dung, report?.files ?? {});
  const fileRow = ({ part, label }: (typeof PARTS)[number]) => (
    <label key={part} className="flex flex-col gap-1.5 text-sm">
      <span className="font-medium text-zinc-300">{label}</span>
      <input
        type="file"
        accept={XLSX}
        disabled={busy}
        onChange={(e) => choose(part, e.target.files?.[0])}
        className={INPUT}
      />
      {files[part] && <span className="text-xs text-zinc-500">Đang chọn: {files[part].name}</span>}
    </label>
  );

  return (
    <div className="flex flex-col gap-5">
      <section className={BOX}>
        <h2 className="text-sm font-bold">1. Chọn tệp Excel xuất từ phần mềm kế toán</h2>
        <p className="mt-1 text-sm text-zinc-400">
          Chọn được tệp nào thì gửi tệp đó, ít nhất một tệp. Tệp chỉ đi qua để đọc, ANSER không lưu lại. Không phải phần
          mềm nào xuất ra cũng đọc được: tệp không dùng được sẽ được nói rõ kèm lý do.
        </p>
        <div className="mt-4 grid gap-4 md:grid-cols-2">{PARTS.filter((p) => p.main).map(fileRow)}</div>
        <details className="mt-4">
          <summary className="cursor-pointer text-sm font-semibold text-zinc-400 hover:text-zinc-200">
            Thêm tệp khách hàng, nhà cung cấp, hàng hoá, công nợ
          </summary>
          <div className="mt-4 grid gap-4 md:grid-cols-2">{PARTS.filter((p) => !p.main).map(fileRow)}</div>
        </details>

        <div className="mt-5 grid gap-4 md:grid-cols-2">
          <label className="flex flex-col gap-1.5 text-sm text-zinc-300">
            Tên đơn vị in trên báo cáo
            <input
              className={TEXT}
              maxLength={200}
              value={companyName}
              onChange={(e) => setCompanyName(e.target.value)}
            />
          </label>
          <label className="flex flex-col gap-1.5 text-sm text-zinc-300">
            Mã muốn đếm thêm (cách nhau bằng dấu phẩy)
            <input
              className={TEXT}
              maxLength={2000}
              value={codesToCount}
              onChange={(e) => setCodesToCount(e.target.value)}
            />
          </label>
          <label className="flex flex-col gap-1.5 text-sm text-zinc-300">
            Ngày lập báo cáo (bỏ trống là hôm nay)
            <input className={TEXT} type="date" value={reportDate} onChange={(e) => setReportDate(e.target.value)} />
          </label>
          <label className="flex flex-col gap-1.5 text-sm text-zinc-300">
            Chứng từ đã nhập hết đến ngày (nếu kế toán đã xác nhận)
            <input
              className={TEXT}
              type="date"
              value={documentsUntil}
              onChange={(e) => setDocumentsUntil(e.target.value)}
            />
          </label>
        </div>

        {tooBig && (
          <p role="alert" className="mt-4 rounded-xl bg-amber-500/10 px-4 py-3 text-sm text-amber-300">
            Các tệp đang chọn nặng {megabytes(total)} MB, vượt giới hạn 5 MB. Bỏ bớt tệp rồi lập lại.
          </p>
        )}

        <button
          type="button"
          onClick={() => submit(files)}
          disabled={busy || tooBig || total === 0}
          className={`mt-5 ${PRIMARY}`}
        >
          {busy ? "Đang lập báo cáo..." : "Lập báo cáo"}
        </button>
      </section>

      {phase.kind === "working" && (
        <section className={BOX} role="status">
          <h2 className="text-sm font-bold">2. {phase.step === "sending" ? "Đang gửi tệp" : "Đang lập báo cáo"}</h2>
          <p className="mt-1 text-sm text-zinc-400">Kho lớn có thể mất vài phút. Giữ trang này mở.</p>
        </section>
      )}

      {error && (
        <section className="rounded-2xl border border-red-500/20 bg-red-500/10 p-5" role="alert">
          <p className="text-sm font-semibold text-red-400">Chưa lập được báo cáo</p>
          <p className="mt-1 text-sm whitespace-pre-line text-red-300/90">{error}</p>
          <button
            type="button"
            className={`mt-3 ${SECONDARY}`}
            disabled={busy || total === 0}
            onClick={() => submit(files)}
          >
            Thử lại
          </button>
        </section>
      )}

      {result && phase.kind === "done" && (
        <>
          <section className={BOX}>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-sm font-bold">3. Báo cáo</h2>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  className={SECONDARY}
                  onClick={() =>
                    download(
                      `${result.ten_tep}.docx`,
                      result.docx_base64,
                      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
                    )
                  }
                >
                  Tải bản Word
                </button>
                {result.phieu_dem_base64 && (
                  <button
                    type="button"
                    className={SECONDARY}
                    onClick={() => download(`phieu_dem_${result.ten_tep}.xlsx`, result.phieu_dem_base64!, XLSX)}
                  >
                    Tải phiếu đếm
                  </button>
                )}
              </div>
            </div>

            {unused.length > 0 && (
              <div className="mt-4 rounded-xl bg-amber-500/10 px-4 py-3 text-sm text-amber-300">
                <p className="font-semibold">Tệp không dùng được:</p>
                <ul className="mt-1 list-disc pl-5">
                  {unused.map((u) => (
                    <li key={u.part}>
                      {u.fileName ?? u.label}: {u.reason}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {/* HTML do Brain dựng từ dữ liệu trong tệp: không cho chạy script hay chạm vào phiên. */}
            <iframe
              title="Báo cáo khám sổ kho"
              sandbox=""
              srcDoc={result.html}
              className="mt-4 h-[70vh] w-full rounded-xl bg-white"
            />
          </section>

          <Message title="Câu hỏi gửi kế toán" text={result.tin_nhan_ke_toan} />
          <Message title="Câu hỏi gửi người giữ kho" text={result.tin_nhan_kho} />

          {result.phieu_dem_base64 && (
            <section className={BOX}>
              <h2 className="text-sm font-bold">4. Nộp lại phiếu đếm đã điền</h2>
              <p className="mt-1 text-sm text-zinc-400">
                Tải phiếu đếm, đếm hàng thật, ghi số vào cột Số lượng thực tế rồi chọn tệp đó ở đây. Các tệp khác giữ
                nguyên như lần lập vừa rồi.
              </p>
              <input
                type="file"
                accept={XLSX}
                disabled={busy}
                className={`mt-4 ${INPUT}`}
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = "";
                  if (!file || !report) return;
                  const chosen = { ...report.files, stock_count_file: file };
                  setFiles(chosen);
                  submit(chosen);
                }}
              />
            </section>
          )}
        </>
      )}
    </div>
  );
}
