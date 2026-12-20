import { afterEach, beforeEach, expect, it, vi } from "vitest";
vi.mock("@/server/db/client", () => import("@test/db"));
vi.mock("@/server/session", () => ({ requireAdminUser: async () => ({ user: { role: "admin" } }) }));

import { resetDb } from "@test/db";
import { DELETE } from "@/app/api/automation/rules/[id]/route";
import { createRule, getRule } from "@/server/store/automation";

const fetchMock = vi.fn();
const ctx = (id: string) => ({ params: Promise.resolve({ id }) });
const remove = (id: string) => DELETE(new Request("http://localhost", { method: "DELETE" }), ctx(id));
const rule = (type = "sales_report_daily") => createRule({ name: "Report", type, n8nWorkflowId: "wf1" });
const json = (data: unknown, status = 200) => Response.json(data, { status });

beforeEach(async () => {
  await resetDb();
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
  vi.stubEnv("N8N_API_URL", "http://n8n.test");
  vi.stubEnv("N8N_API_KEY", "test");
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

it("tắt workflow riêng trước khi xoá quy tắc", async () => {
  const r = await rule();
  fetchMock.mockResolvedValueOnce(json({ active: false }));
  expect((await remove(r.id)).status).toBe(204);
  expect(fetchMock).toHaveBeenCalledWith(
    "http://n8n.test/api/v1/workflows/wf1/deactivate",
    expect.objectContaining({ method: "POST" }),
  );
  expect(await getRule(r.id)).toBeUndefined();
});

it.each([500, 200])("giữ quy tắc khi n8n lỗi hoặc chưa dừng (HTTP %s)", async (status) => {
  const r = await rule();
  fetchMock.mockResolvedValueOnce(json({ active: true }, status));
  expect((await remove(r.id)).status).toBe(502);
  expect(await getRule(r.id)).toBeDefined();
});

it("không dừng workflow dùng chung và chỉ tắt khi xoá quy tắc cuối", async () => {
  const a = await rule();
  const b = await rule();
  expect((await remove(a.id)).status).toBe(204);
  expect(fetchMock).not.toHaveBeenCalled();
  expect(await getRule(b.id)).toBeDefined();
  fetchMock.mockResolvedValueOnce(json({ active: false }));
  expect((await remove(b.id)).status).toBe(204);
  expect(fetchMock).toHaveBeenCalledTimes(1);
});

it("xoá quy tắc chưa liên kết không cần n8n", async () => {
  const r = await createRule({ name: "Local" });
  expect((await remove(r.id)).status).toBe(204);
  expect(fetchMock).not.toHaveBeenCalled();
});

it("xoá được quy tắc khi n8n trả 404 vì workflow đã mất", async () => {
  const r = await rule();
  fetchMock.mockResolvedValueOnce(json({ message: "Not Found" }, 404));
  expect((await remove(r.id)).status).toBe(204);
  expect(await getRule(r.id)).toBeUndefined();
});

it("giữ quy tắc và báo lỗi tiếng Việt khi mất kết nối", async () => {
  const r = await rule();
  fetchMock.mockRejectedValueOnce(new TypeError("fetch failed"));
  const response = await remove(r.id);
  expect(response.status).toBe(502);
  expect((await response.json()).message).toContain("quy tắc chưa bị xoá");
  expect(await getRule(r.id)).toBeDefined();
});

it("hai yêu cầu xoá đồng thời chỉ dừng workflow chung một lần", async () => {
  const a = await rule();
  const b = await rule();
  fetchMock.mockResolvedValueOnce(json({ active: false }));
  const responses = await Promise.all([remove(a.id), remove(b.id)]);
  expect(responses.map((r) => r.status)).toEqual([204, 204]);
  expect(fetchMock).toHaveBeenCalledTimes(1);
  expect(await getRule(a.id)).toBeUndefined();
  expect(await getRule(b.id)).toBeUndefined();
});

it("chuyển workflow tồn kho cho ngưỡng đang bật rồi dừng khi xoá ngưỡng cuối", async () => {
  const template = await rule("low_stock_alert");
  const disabled = await createRule({ name: "Đã tắt", enabled: false });
  const threshold = await createRule({ name: "Kho A", thresholdQty: 15 });
  expect((await remove(template.id)).status).toBe(204);
  expect(fetchMock).not.toHaveBeenCalled();
  expect(await getRule(threshold.id)).toMatchObject({ n8nWorkflowId: "wf1", enabled: true, thresholdQty: 15 });
  expect((await getRule(disabled.id))?.n8nWorkflowId).toBeNull();
  fetchMock.mockResolvedValueOnce(json({ active: false }));
  expect((await remove(threshold.id)).status).toBe(204);
  expect(fetchMock).toHaveBeenCalledTimes(1);
});
