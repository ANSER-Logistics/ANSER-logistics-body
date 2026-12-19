import { beforeEach, describe, expect, it, vi } from "vitest";

const listN8nWorkflows = vi.hoisted(() => vi.fn());
const createN8nWorkflow = vi.hoisted(() => vi.fn());
const activateN8nWorkflow = vi.hoisted(() => vi.fn());
const findSmtpCredentialId = vi.hoisted(() => vi.fn());
const ensureWebhookAuthCredentialId = vi.hoisted(() => vi.fn());
const isN8nApiConfigured = vi.hoisted(() => vi.fn());

vi.mock("@/server/n8nApi", () => ({
  listN8nWorkflows,
  createN8nWorkflow,
  activateN8nWorkflow,
  findSmtpCredentialId,
  ensureWebhookAuthCredentialId,
  isN8nApiConfigured,
}));
vi.mock("@/server/session", () => ({ requireAdminUser: async () => ({ user: { id: "admin-1" } }) }));
vi.mock("@/server/store/automation", () => ({
  listRules: async () => [],
  createRule: async (input: unknown) => ({ id: "rule-1", ...(input as object) }),
  updateRule: async (id: string, input: unknown) => ({ id, ...(input as object) }),
}));

import { POST } from "@/app/api/automation/rules/deploy/route";

const post = () =>
  POST(new Request("http://body.test/api/automation/rules/deploy", {
    method: "POST",
    body: JSON.stringify({ type: "customer_welcome" }),
  }));

beforeEach(() => {
  listN8nWorkflows.mockReset().mockResolvedValue([]);
  createN8nWorkflow.mockReset().mockResolvedValue({ id: "wf-1" });
  activateN8nWorkflow.mockReset().mockResolvedValue({ active: true });
  findSmtpCredentialId.mockReset().mockResolvedValue(null);
  ensureWebhookAuthCredentialId.mockReset().mockResolvedValue("cred-7");
  isN8nApiConfigured.mockReset().mockReturnValue(true);
});

// issue #66 — webhook của template customer_welcome phải được gắn credential
// httpHeaderAuth khi tạo mới, giống cách SMTP đã được gắn cho node email.
describe("POST /api/automation/rules/deploy — credential xác thực webhook (issue #66)", () => {
  it("có N8N_WEBHOOK_TOKEN thì gắn credential httpHeaderAuth vào node Webhook khi tạo workflow mới", async () => {
    vi.stubEnv("N8N_WEBHOOK_TOKEN", "bi-mat-123");

    const res = await post();

    expect(res.status).toBe(200);
    expect(ensureWebhookAuthCredentialId).toHaveBeenCalledWith("bi-mat-123");
    const sentNodes = createN8nWorkflow.mock.calls[0][0].nodes as Array<{
      type: string;
      credentials?: Record<string, { id: string }>;
    }>;
    const webhookNode = sentNodes.find((n) => n.type === "n8n-nodes-base.webhook");
    expect(webhookNode?.credentials).toEqual({ httpHeaderAuth: { id: "cred-7" } });

    vi.unstubAllEnvs();
  });

  it("chưa đặt N8N_WEBHOOK_TOKEN thì không gọi ensureWebhookAuthCredentialId và không gắn credential", async () => {
    vi.stubEnv("N8N_WEBHOOK_TOKEN", "");

    await post();

    expect(ensureWebhookAuthCredentialId).not.toHaveBeenCalled();
    const sentNodes = createN8nWorkflow.mock.calls[0][0].nodes as Array<{
      type: string;
      credentials?: Record<string, { id: string }>;
    }>;
    const webhookNode = sentNodes.find((n) => n.type === "n8n-nodes-base.webhook");
    expect(webhookNode?.credentials).toBeUndefined();

    vi.unstubAllEnvs();
  });

  it("workflow đã tồn tại trong n8n thì không gọi lại ensureWebhookAuthCredentialId", async () => {
    vi.stubEnv("N8N_WEBHOOK_TOKEN", "bi-mat-123");
    // "Khách hàng mới → Welcome" là trường `name` BÊN TRONG file JSON (khác với
    // TEMPLATE_META.customer_welcome.name "Chào mừng khách hàng mới", dùng để hiển thị) —
    // route so khớp workflow đã tồn tại bằng tên trong file, không phải tên hiển thị.
    listN8nWorkflows.mockResolvedValue([{ id: "wf-cu", name: "Khách hàng mới → Welcome", active: true }]);

    await post();

    expect(ensureWebhookAuthCredentialId).not.toHaveBeenCalled();
    expect(createN8nWorkflow).not.toHaveBeenCalled();

    vi.unstubAllEnvs();
  });
});
