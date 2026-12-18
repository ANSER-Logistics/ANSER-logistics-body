import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const getRule = vi.hoisted(() => vi.fn());
vi.mock("@/server/session", () => ({ requireAdminUser: async () => ({ user: { id: "u-1" } }) }));
vi.mock("@/server/store/automation", () => ({ getRule, updateRule: vi.fn() }));
vi.mock("@/server/n8nApi", () => ({ isN8nApiConfigured: () => true, activateN8nWorkflow: vi.fn() }));

import { POST } from "@/app/api/automation/rules/[id]/run/route";

const fetchMock = vi.fn<typeof fetch>();
const run = () =>
  POST(new Request("http://body.test/api/automation/rules/r-1/run", { method: "POST" }), {
    params: Promise.resolve({ id: "r-1" }),
  });

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
  vi.stubEnv("N8N_WEBHOOK_URL", "http://localhost:5679/webhook");
  vi.stubEnv("N8N_NOTIFY_EMAIL", "chu@example.com");
  getRule.mockResolvedValue({ id: "r-1", type: "customer_welcome", n8nWorkflowId: "wf1", enabled: true });
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("POST /api/automation/rules/[id]/run — webhook (#66)", () => {
  it("nút Chạy gọi webhook new-customer kèm header X-Webhook-Token", async () => {
    vi.stubEnv("N8N_WEBHOOK_TOKEN", "token-bi-mat");
    fetchMock.mockResolvedValue(new Response(null, { status: 200 }));

    expect((await run()).status).toBe(200);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("http://localhost:5679/webhook/new-customer");
    expect(init?.headers).toMatchObject({ "X-Webhook-Token": "token-bi-mat" });
    expect(JSON.parse(String(init?.body))).toMatchObject({ notify_email: "chu@example.com" });
  });

  it("n8n từ chối vì sai/thiếu token (403) thì báo 502, không báo đã chạy thử", async () => {
    vi.stubEnv("N8N_WEBHOOK_TOKEN", "sai");
    fetchMock.mockResolvedValue(new Response("Authorization data is wrong!", { status: 403 }));

    const res = await run();
    expect(res.status).toBe(502);
    expect((await res.json()).message).toMatch(/thất bại/);
  });
});
