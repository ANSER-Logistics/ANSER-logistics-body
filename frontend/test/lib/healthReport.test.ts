import { describe, expect, it, vi } from "vitest";
import { pollHealthReport, totalBytes, unusedFiles } from "@/lib/healthReport";

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

function run(responses: Array<Response | Error>) {
  const fetchFn = vi.fn<typeof fetch>(async () => {
    const next = responses.shift() ?? json({ status: "running" });
    if (next instanceof Error) throw next;
    return next;
  });
  let clock = 0;
  const sleeps: number[] = [];
  const outcome = pollHealthReport("t 1", {
    pollAfterS: 3,
    expiresAfterS: 900,
    fetchFn,
    now: () => clock,
    sleep: async (ms) => {
      sleeps.push(ms);
      clock += ms;
    },
  });
  return { outcome, fetchFn, sleeps };
}

describe("pollHealthReport", () => {
  it("đang chạy rồi xong", async () => {
    const result = { html: "<p/>" };
    const { outcome, fetchFn, sleeps } = run([json({ status: "running" }), json({ status: "completed", result })]);
    expect(await outcome).toEqual({ kind: "done", result });
    expect(fetchFn.mock.calls[0][0]).toBe("/api/ai/health-report/t%201");
    expect(sleeps).toEqual([3000, 3000]);
  });

  it("hỏng thì trả câu lỗi nguyên văn", async () => {
    const { outcome } = run([json({ status: "failed", error: "Tệp thiếu cột Mã hàng." })]);
    expect(await outcome).toEqual({ kind: "failed", message: "Tệp thiếu cột Mã hàng." });
  });

  it("404 là hết hạn", async () => {
    const { outcome } = run([json({ message: "Báo cáo đã hết hạn, vui lòng lập lại." }, 404)]);
    expect(await outcome).toEqual({ kind: "expired", message: "Báo cáo đã hết hạn, vui lòng lập lại." });
  });

  it("lỗi thoáng qua và 503 bận thì chờ rồi hỏi lại", async () => {
    const { outcome, sleeps } = run([
      new Error("mạng"),
      json({ message: "bận", retry_after_s: 30 }, 503),
      json({ status: "completed", result: { html: "x" } }),
    ]);
    expect(await outcome).toMatchObject({ kind: "done" });
    expect(sleeps).toEqual([3000, 3000, 30000]);
  });

  it("ba lỗi liên tiếp thì bỏ cuộc", async () => {
    const { outcome, fetchFn } = run([json({}, 502), json({}, 502), json({ message: "Lỗi máy" }, 502)]);
    expect(await outcome).toEqual({ kind: "gave_up", message: "Lỗi máy" });
    expect(fetchFn).toHaveBeenCalledTimes(3);
  });

  it("hết phiên thì dừng ngay", async () => {
    const { outcome, fetchFn } = run([json({ message: "Chưa đăng nhập." }, 401)]);
    expect(await outcome).toEqual({ kind: "gave_up", message: "Chưa đăng nhập." });
    expect(fetchFn).toHaveBeenCalledTimes(1);
  });

  it("quá thời hạn thì dừng", async () => {
    const { outcome } = run([]);
    expect(await outcome).toMatchObject({ kind: "gave_up" });
  });

  it("bị huỷ thì không hỏi nữa", async () => {
    const controller = new AbortController();
    controller.abort();
    const fetchFn = vi.fn<typeof fetch>();
    const outcome = await pollHealthReport("t", {
      pollAfterS: 1,
      expiresAfterS: 60,
      signal: controller.signal,
      fetchFn,
      sleep: async () => {},
    });
    expect(outcome).toEqual({ kind: "aborted" });
    expect(fetchFn).not.toHaveBeenCalled();
  });
});

describe("tệp", () => {
  const file = (name: string, size: number) => new File([new Uint8Array(size)], name);

  it("tổng dung lượng cộng mọi tệp đã chọn", () => {
    expect(totalBytes({ inventory_file: file("a", 3), customers_file: file("b", 4) })).toBe(7);
  });

  it("tệp không dùng được hiện theo tên tệp của người dùng", () => {
    expect(unusedFiles({ customers_file: "Không đọc được." }, { customers_file: file("KH tháng 11.xlsx", 1) })).toEqual(
      [
        {
          part: "customers_file",
          label: "Danh sách khách hàng",
          fileName: "KH tháng 11.xlsx",
          reason: "Không đọc được.",
        },
      ],
    );
  });
});
