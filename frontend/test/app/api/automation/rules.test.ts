import { afterEach, beforeEach, expect, it, vi } from "vitest";
vi.mock("@/server/db/client", () => import("@test/db"));
vi.mock("@/server/session", () => ({ requireAdminUser: async () => ({ user: { role: "admin" } }) }));

import { resetDb } from "@test/db";
import { DELETE } from "@/app/api/automation/rules/[id]/route";
import { PATCH } from "@/app/api/automation/rules/[id]/schedule/route";
import { createRule, getRule } from "@/server/store/automation";

const fetchMock = vi.fn();
const ctx = (id: string) => ({ params: Promise.resolve({ id }) });
const req = (body: unknown) => new Request("http://localhost", { method: "PATCH", body: JSON.stringify(body) });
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
  fetchMock.mockImplementationOnce(async () => {
    expect(await getRule(r.id)).toBeDefined();
    return json({ active: false });
  });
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

it("thiếu Schedule Trigger thì báo lỗi và không PUT workflow", async () => {
  const r = await rule();
  fetchMock.mockResolvedValueOnce(json({ name: "Report", nodes: [], connections: {} }));
  expect((await PATCH(req({ hour: 9 }), ctx(r.id))).status).toBe(409);
  expect(fetchMock).toHaveBeenCalledTimes(1);
});

it.each([
  ["sales_report_daily", { hour: 9.5 }],
  ["sales_report_daily", { hour: null }],
  ["sales_report_daily", { hour: "" }],
  ["sales_report_daily", { hour: true }],
  ["sales_report_daily", { hour: 24 }],
  ["sales_report_weekly", { hour: 9, day: 7 }],
  ["sales_report_weekly", { hour: 9, day: -1 }],
  ["sales_report_monthly", { hour: 9, day: 32 }],
  ["sales_report_monthly", { hour: 9, day: 0 }],
  ["sales_report_monthly", { hour: 9, day: 1.5 }],
])("từ chối lịch %s %j trước khi gọi n8n", async (type, body) => {
  const r = await rule(type);
  expect((await PATCH(req(body), ctx(r.id))).status).toBe(400);
  expect(fetchMock).not.toHaveBeenCalled();
});

it.each([
  ["sales_report_daily", { hour: 0 }, { triggerAtHour: 0 }],
  ["sales_report_weekly", { hour: 23, day: 0 }, { triggerAtHour: 23, triggerAtDay: [0] }],
  ["sales_report_monthly", { hour: 9, day: 31 }, { triggerAtHour: 9, triggerAtDayOfMonth: 31 }],
])("cập nhật lịch hợp lệ %s", async (type, body, expected) => {
  const r = await rule(type);
  const nodes = [{ id: "s", name: "Schedule", type: "n8n-nodes-base.scheduleTrigger", parameters: {} }];
  fetchMock.mockResolvedValueOnce(json({ name: "Report", nodes, connections: {} }));
  fetchMock.mockResolvedValueOnce(json({}));
  expect((await PATCH(req(body), ctx(r.id))).status).toBe(200);
  const payload = JSON.parse(fetchMock.mock.calls[1][1].body);
  expect(payload.nodes[0].parameters.rule.interval[0]).toMatchObject(expected);
});
