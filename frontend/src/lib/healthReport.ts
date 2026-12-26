/**
 * Phần thuần của màn khám sổ kho (Body#267): danh sách tệp, giới hạn dung lượng,
 * và vòng chờ kết quả. Không đụng DOM hay DB để test được trong node.
 */

export const MAX_TOTAL_BYTES = 5 * 1024 * 1024;

/** Tên phần multipart đúng theo hợp đồng Brain `/api/v1/health-report/jobs/files`. */
export const PARTS = [
  { part: "inventory_file", label: "Tổng hợp nhập – xuất – tồn", main: true },
  { part: "stock_count_file", label: "Phiếu đếm kho đã điền", main: true },
  { part: "stock_ledger_file", label: "Sổ chi tiết vật tư hàng hoá", main: true },
  { part: "previous_inventory_file", label: "Bản nhập – xuất – tồn xuất lần trước", main: true },
  { part: "customers_file", label: "Danh sách khách hàng", main: false },
  { part: "suppliers_file", label: "Danh sách nhà cung cấp", main: false },
  { part: "products_file", label: "Danh mục hàng hoá", main: false },
  { part: "invoices_file", label: "Chi tiết công nợ theo hoá đơn", main: false },
] as const;

export type PartName = (typeof PARTS)[number]["part"];
export const PART_NAMES: readonly string[] = PARTS.map((p) => p.part);

export type ChosenFiles = Partial<Record<PartName, File>>;

export type HealthReportResult = {
  html: string;
  docx_base64: string;
  phieu_dem_base64: string | null;
  ten_tep: string;
  tep_khong_dung: Record<string, string>;
  tin_nhan_ke_toan: string;
  tin_nhan_kho: string;
};

export const totalBytes = (files: ChosenFiles) => Object.values(files).reduce((sum, f) => sum + (f?.size ?? 0), 0);

export const megabytes = (bytes: number) => (bytes / 1024 / 1024).toFixed(1);

/** Tệp Brain không dùng được, hiện lại theo TÊN TỆP người dùng đã chọn. */
export function unusedFiles(unused: Record<string, string> | undefined, files: ChosenFiles) {
  return Object.entries(unused ?? {}).map(([part, reason]) => ({
    part,
    label: PARTS.find((p) => p.part === part)?.label ?? part,
    fileName: files[part as PartName]?.name ?? null,
    reason,
  }));
}

export type PollOutcome =
  | { kind: "done"; result: HealthReportResult }
  | { kind: "failed"; message: string }
  | { kind: "expired"; message: string }
  | { kind: "gave_up"; message: string }
  | { kind: "aborted" };

const EXPIRED = "Báo cáo đã hết hạn, vui lòng lập lại.";
const MAX_CONSECUTIVE_ERRORS = 3;

type PollOptions = {
  pollAfterS: number;
  expiresAfterS: number;
  signal?: AbortSignal;
  fetchFn?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
  now?: () => number;
};

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * Hỏi kết quả tới khi xong. Lỗi thoáng qua (mạng, 502, 503) không bỏ cuộc ngay vì
 * Brain vẫn đang tính; `failed` và hết hạn thì dừng liền.
 */
export async function pollHealthReport(taskId: string, options: PollOptions): Promise<PollOutcome> {
  const { signal, fetchFn = fetch, sleep = wait, now = Date.now } = options;
  const interval = Math.max(1, options.pollAfterS) * 1000;
  const deadline = now() + Math.max(60, options.expiresAfterS) * 1000;
  let errors = 0;
  let pause = interval;

  while (now() < deadline) {
    await sleep(pause);
    pause = interval;
    if (signal?.aborted) return { kind: "aborted" };

    let response: Response;
    let data: {
      status?: string;
      result?: HealthReportResult;
      error?: string;
      message?: string;
      retry_after_s?: number;
    };
    try {
      response = await fetchFn(`/api/ai/health-report/${encodeURIComponent(taskId)}`, { signal, cache: "no-store" });
      data = await response.json();
    } catch {
      if (signal?.aborted) return { kind: "aborted" };
      if (++errors >= MAX_CONSECUTIVE_ERRORS) {
        return { kind: "gave_up", message: "Mất kết nối khi chờ báo cáo. Kiểm tra mạng rồi lập lại." };
      }
      continue;
    }

    if (response.status === 404) return { kind: "expired", message: data.message ?? EXPIRED };
    if (!response.ok) {
      if (response.status === 401) return { kind: "gave_up", message: data.message ?? "Phiên đăng nhập đã hết." };
      if (++errors >= MAX_CONSECUTIVE_ERRORS) {
        return { kind: "gave_up", message: data.message ?? `Lỗi ${response.status} khi chờ báo cáo.` };
      }
      if (data.retry_after_s) pause = data.retry_after_s * 1000;
      continue;
    }
    errors = 0;

    if (data.status === "completed" && data.result) return { kind: "done", result: data.result };
    if (data.status === "failed") return { kind: "failed", message: data.error ?? "Không lập được báo cáo." };
  }
  return { kind: "gave_up", message: "Chờ quá lâu mà chưa có báo cáo. Lập lại sau ít phút." };
}
