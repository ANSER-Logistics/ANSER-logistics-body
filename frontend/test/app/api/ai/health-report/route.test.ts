import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const who = vi.hoisted(() => ({ id: "u-1" as string | null, warehouse: "kho-1" as string | null }));
vi.mock("@/server/session", () => ({
  requireSessionUser: async () =>
    who.id ? { user: { id: who.id } } : { response: Response.json({ message: "Chưa đăng nhập." }, { status: 401 }) },
}));
vi.mock("@/server/store/warehouses", () => ({
  firstWarehouse: async () => (who.warehouse ? { id: who.warehouse } : undefined),
}));

import { GET } from "@/app/api/ai/health-report/[taskId]/route";
import { POST } from "@/app/api/ai/health-report/route";

const BASE = "http://brain.test";
const TASK = "a".repeat(32);
const fetchMock = vi.fn<typeof fetch>();

const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", ...headers } });
const accepted = () => json({ task_id: TASK, status: "running", poll_after_s: 3, expires_after_s: 900 }, 202);

const xlsx = (name: string, size = 10) => new File([new Uint8Array(size)], name);

function upload(parts: Record<string, File | string>) {
  const form = new FormData();
  for (const [k, v] of Object.entries(parts)) form.append(k, v);
  return POST(new Request("http://body.test/api/ai/health-report", { method: "POST", body: form }));
}
const poll = (taskId = TASK) => GET(new Request("http://body.test/x"), { params: Promise.resolve({ taskId }) });

const sent = (i = 0) => {
  const [url, init] = fetchMock.mock.calls[i];
  return { url: String(url), headers: (init?.headers ?? {}) as Record<string, string>, body: init?.body };
};

beforeEach(() => {
  who.id = "u-1";
  who.warehouse = "kho-1";
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
  vi.stubEnv("BRAIN_URL", BASE);
  vi.stubEnv("BRAIN_API_TOKEN", "tok");
  vi.stubEnv("BRAIN_HMAC_KEY", "");
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("POST /api/ai/health-report", () => {
  it("chuyển tệp và ô chữ sang Brain với danh tính lấy ở server", async () => {
    fetchMock.mockResolvedValue(accepted());
    const res = await upload({
      inventory_file: xlsx("NXT T11.xlsx"),
      company_name: " Công ty Mẫu ",
      report_date: "2026-12-27",
      documents_until: "",
      codes_to_count: "DN-1, DN-2",
    });

    expect(res.status).toBe(202);
    expect(await res.json()).toEqual({ taskId: TASK, pollAfterS: 3, expiresAfterS: 900 });
    const { url, headers, body } = sent();
    expect(url).toBe(`${BASE}/api/v1/health-report/jobs/files`);
    expect(headers).toMatchObject({ "X-User-Id": "u-1", "X-Store-Id": "kho-1", "X-API-Token": "tok" });
    const form = body as FormData;
    expect((form.get("inventory_file") as File).name).toBe("NXT T11.xlsx");
    expect(form.get("company_name")).toBe("Công ty Mẫu");
    expect(form.get("codes_to_count")).toBe("DN-1, DN-2");
    expect(form.has("documents_until")).toBe(false);
  });

  it("không chuyển tệp khách hàng, nhà cung cấp, công nợ sang Brain", async () => {
    fetchMock.mockResolvedValue(accepted());
    const personal = {
      customers_file: xlsx("kh.xlsx"),
      suppliers_file: xlsx("ncc.xlsx"),
      invoices_file: xlsx("cn.xlsx"),
    };
    await upload({ inventory_file: xlsx("a.xlsx"), ...personal });

    expect([...(sent().body as FormData).keys()]).toEqual(["inventory_file"]);
    expect((await upload(personal)).status).toBe(400);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("không nhận danh tính từ trình duyệt và không chuyển phần lạ", async () => {
    fetchMock.mockResolvedValue(accepted());
    await upload({ inventory_file: xlsx("a.xlsx"), user_id: "u-khac", store_id: "kho-khac", la: xlsx("la.xlsx") });

    const form = sent().body as FormData;
    expect([...form.keys()]).toEqual(["inventory_file"]);
    expect(sent().headers["X-User-Id"]).toBe("u-1");
  });

  it("có bật HMAC thì vẫn gửi danh tính cùng chữ ký", async () => {
    vi.stubEnv("BRAIN_HMAC_KEY", "khoa-thu");
    fetchMock.mockResolvedValue(accepted());
    await upload({ inventory_file: xlsx("a.xlsx") });

    expect(sent().headers).toMatchObject({ "X-User-Id": "u-1", "X-Store-Id": "kho-1", "X-Key-Id": "body" });
    expect(sent().headers["X-Signature"]).toMatch(/^v1=[0-9a-f]{64}$/);
  });

  it("chưa đăng nhập thì 401 và không gọi Brain", async () => {
    who.id = null;
    expect((await upload({ inventory_file: xlsx("a.xlsx") })).status).toBe(401);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each([
    ["không có tệp nào", {}, 400],
    [
      "tổng quá 4 MB",
      { inventory_file: xlsx("a.xlsx", 3 * 1024 * 1024), stock_count_file: xlsx("b.xlsx", 3 * 1024 * 1024) },
      413,
    ],
    ["ngày sai dạng", { inventory_file: xlsx("a.xlsx"), report_date: "27/12/2026" }, 400],
    ["tên quá dài", { inventory_file: xlsx("a.xlsx"), company_name: "a".repeat(201) }, 400],
  ])("%s thì chặn trước khi gọi Brain", async (_name, parts, status) => {
    const res = await upload(parts as Record<string, File | string>);
    expect(res.status).toBe(status);
    expect(await res.json()).toEqual({ message: expect.any(String) });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("chưa có kho thì 409", async () => {
    who.warehouse = null;
    expect((await upload({ inventory_file: xlsx("a.xlsx") })).status).toBe(409);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("Brain bận thì 503 kèm Retry-After để người dùng thử lại", async () => {
    fetchMock.mockResolvedValue(json({ detail: "Đang đông" }, 503, { "Retry-After": "30" }));
    const res = await upload({ inventory_file: xlsx("a.xlsx") });
    expect(res.status).toBe(503);
    expect(res.headers.get("Retry-After")).toBe("30");
    expect(await res.json()).toMatchObject({ retry_after_s: 30 });
  });

  it("Brain từ chối dữ liệu (422) thì giữ nguyên câu của Brain", async () => {
    fetchMock.mockResolvedValue(json({ detail: "Chưa có tệp nào." }, 422));
    const res = await upload({ inventory_file: xlsx("a.xlsx") });
    expect(res.status).toBe(422);
    expect(await res.json()).toEqual({ message: "Chưa có tệp nào." });
  });

  it("không nối được Brain thì không lộ địa chỉ nội bộ", async () => {
    fetchMock.mockRejectedValue(new Error("ECONNREFUSED"));
    const res = await upload({ inventory_file: xlsx("a.xlsx") });
    expect(res.status).toBe(502);
    expect(JSON.stringify(await res.json())).not.toContain("brain.test");
  });
});

describe("GET /api/ai/health-report/[taskId]", () => {
  it("trả nguyên trạng thái đang chạy, rồi xong, không cho lưu đệm", async () => {
    fetchMock.mockResolvedValueOnce(json({ status: "running" }));
    fetchMock.mockResolvedValueOnce(json({ status: "completed", result: { html: "<p>ok</p>" } }));

    expect(await (await poll()).json()).toEqual({ status: "running" });
    const res = await poll();
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(await res.json()).toEqual({ status: "completed", result: { html: "<p>ok</p>" } });
    expect(sent().url).toBe(`${BASE}/api/v1/health-report/jobs/${TASK}`);
    expect(sent().headers).toMatchObject({ "X-User-Id": "u-1", "X-Store-Id": "kho-1" });
  });

  it("việc hỏng thì trả câu lỗi nguyên văn", async () => {
    const failed = { status: "failed", error: "Không đọc được bảng tồn kho.", error_status: 422 };
    fetchMock.mockResolvedValue(json(failed));
    expect(await (await poll()).json()).toEqual(failed);
  });

  it("tài khoản khác hỏi bằng danh tính của chính mình nên nhận 'hết hạn'", async () => {
    who.id = "u-2";
    fetchMock.mockResolvedValue(json({ detail: "Task not found" }, 404));
    const res = await poll();
    expect(sent().headers["X-User-Id"]).toBe("u-2");
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ message: "Báo cáo đã hết hạn, vui lòng lập lại." });
  });

  it.each(["../task/1", "a/b", "ngan", ""])("mã việc lạ %j thì 404, không gọi Brain", async (taskId) => {
    expect((await poll(taskId)).status).toBe(404);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("chưa đăng nhập thì 401", async () => {
    who.id = null;
    expect((await poll()).status).toBe(401);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
