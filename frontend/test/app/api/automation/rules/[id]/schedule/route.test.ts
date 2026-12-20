import { readFile } from "node:fs/promises";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
vi.mock("@/server/db/client", () => import("@test/db"));
vi.mock("@/server/session", () => ({ requireAdminUser: async () => ({ user: { role: "admin" } }) }));

import { resetDb } from "@test/db";
import { PATCH } from "@/app/api/automation/rules/[id]/schedule/route";
import { createRule } from "@/server/store/automation";

const fetchMock = vi.fn();
const ctx = (id: string) => ({ params: Promise.resolve({ id }) });
const req = (body: unknown) => new Request("http://localhost", { method: "PATCH", body: JSON.stringify(body) });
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
  ["sales_report_monthly", { hour: 9, day: 29 }],
  ["sales_report_monthly", { hour: 9, day: 30 }],
  ["sales_report_monthly", { hour: 9, day: 31 }],
  ["sales_report_monthly", { hour: 9, day: 32 }],

  ["sales_report_monthly", { hour: 9, day: 0 }],
  ["sales_report_monthly", { hour: 9, day: 1.5 }],
])("từ chối lịch %s %j trước khi gọi n8n", async (type, body) => {
  const r = await rule(type);
  expect((await PATCH(req(body), ctx(r.id))).status).toBe(400);
  expect(fetchMock).not.toHaveBeenCalled();
});

it.each([
  ["sales_report_daily", { hour: 0 }, { field: "days", daysInterval: 1, triggerAtHour: 0 }],
  [
    "sales_report_weekly",
    { hour: 23, day: 0 },
    { triggerAtHour: 23, field: "weeks", weeksInterval: 1, triggerAtDay: [0] },
  ],
  [
    "sales_report_monthly",
    { hour: 9, day: 28 },
    { triggerAtHour: 9, field: "months", monthsInterval: 1, triggerAtDayOfMonth: 28 },
  ],
])("cập nhật lịch hợp lệ %s", async (type, body, expected) => {
  const r = await rule(type);
  const nodes = [{ id: "s", name: "Schedule", type: "n8n-nodes-base.scheduleTrigger", parameters: {} }];
  fetchMock.mockResolvedValueOnce(json({ name: "Report", nodes, connections: {} }));
  fetchMock.mockResolvedValueOnce(json({}));
  expect((await PATCH(req(body), ctx(r.id))).status).toBe(200);
  const payload = JSON.parse(fetchMock.mock.calls[1][1].body);
  expect(payload.nodes[0].parameters.rule.interval[0]).toEqual({ ...expected, triggerAtMinute: 0 });
});

it.each([
  ["daily", { field: "days", daysInterval: 1 }],
  ["weekly", { field: "weeks", weeksInterval: 1, triggerAtDay: [1] }],
  ["monthly", { field: "months", monthsInterval: 1, triggerAtDayOfMonth: 1 }],
])("template %s đặt lịch lúc 20 giờ 00", async (period, expected) => {
  const file = await readFile(`n8n-workflows/${period}_sales_report.json`, "utf8");
  const trigger = JSON.parse(file).nodes.find(
    (node: { type: string }) => node.type === "n8n-nodes-base.scheduleTrigger",
  );
  expect(trigger.parameters.rule.interval).toEqual([{ ...expected, triggerAtHour: 20, triggerAtMinute: 0 }]);
});
