import { beforeEach, it, expect, vi } from "vitest";
import { GET } from "@/app/api/automation/rules/[id]/schedule/route";
const mocks = vi.hoisted(() => ({ auth: vi.fn(), rule: vi.fn(), workflow: vi.fn() }));
vi.mock("@/server/session", () => ({ requireAdminUser: mocks.auth }));
vi.mock("@/server/store/automation", () => ({ getRule: mocks.rule }));
vi.mock("@/server/n8nApi", () => ({ getN8nWorkflow: mocks.workflow, isN8nApiConfigured: () => true }));
const get = () => GET(new Request("http://localhost"), { params: Promise.resolve({ id: "A" }) });
beforeEach(() => {
  vi.resetAllMocks();
  mocks.auth.mockResolvedValue({ user: { role: "admin" } });
});
it.each([401, 403])("chặn truy cập trước khi đọc workflow (%i)", async (status) => {
  mocks.auth.mockResolvedValue({ response: new Response(null, { status }) });
  expect((await get()).status).toBe(status);
  expect(mocks.rule).not.toHaveBeenCalled();
});
function setup(type: string, interval: unknown[]) {
  mocks.rule.mockResolvedValue({ type: "sales_report_" + type, n8nWorkflowId: "wf" });
  mocks.workflow.mockResolvedValue({
    nodes: [{ type: "n8n-nodes-base.scheduleTrigger", parameters: { rule: { interval } } }],
  });
}
it.each([
  ["weekly", { field: "weeks", triggerAtDay: [0], triggerAtHour: 0 }, { hour: 0, day: 0 }],
  ["monthly", { field: "months", triggerAtDayOfMonth: 15, triggerAtHour: 9 }, { hour: 9, day: 15 }],
  ["daily", { field: "hours", hoursInterval: 24, triggerAtHour: 20 }, { hour: 20 }],
  ["daily", { field: "days", daysInterval: 1, triggerAtHour: 7 }, { hour: 7 }],
] as const)("đọc lịch %s", async (type, interval, expected) => {
  setup(type, [interval]);
  expect(await (await get()).json()).toEqual(expected);
});
it("không rút lịch nhiều thứ thành một ngày", async () => {
  setup("weekly", [{ field: "weeks", triggerAtDay: [1, 2], triggerAtHour: 10 }]);
  expect((await get()).status).toBe(409);
});

it.each([1, 28])("mở được lịch tháng ngày %i", async (day) => {
  setup("monthly", [{ field: "months", triggerAtDayOfMonth: day, triggerAtHour: 9 }]);
  const response = await get();
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ hour: 9, day });
});

it.each([29, 30, 31])("từ chối mở lịch cũ ngày %i vì form chỉ hỗ trợ ngày 1–28", async (day) => {
  setup("monthly", [{ field: "months", triggerAtDayOfMonth: day, triggerAtHour: 9 }]);
  const response = await get();
  expect(response.status).toBe(409);
  expect((await response.json()).message).toContain("n8n");
});
