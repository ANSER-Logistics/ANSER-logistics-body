// Client cho n8n Public REST API (khác với triggerN8nWebhook trong n8n.ts, vốn chỉ gọi
// webhook URL). Dùng để điều khiển thật: bật/tắt workflow, đọc lịch sử chạy — cần API key
// tạo thủ công trong n8n UI (Settings → API).

export type N8nExecutionSummary = {
  id: string | number;
  status: string;
  mode?: string;
  startedAt?: string;
  stoppedAt?: string | null;
};

function n8nConfig() {
  const baseUrl = process.env.N8N_API_URL;
  const apiKey = process.env.N8N_API_KEY;
  return { baseUrl, apiKey, configured: Boolean(baseUrl && apiKey) };
}

export function isN8nApiConfigured() {
  return n8nConfig().configured;
}

export class N8nApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

async function n8nApiFetch(path: string, init?: RequestInit) {
  const { baseUrl, apiKey, configured } = n8nConfig();
  if (!configured) {
    throw new Error(
      "Chưa cấu hình N8N_API_URL/N8N_API_KEY — tạo API key ở n8n UI (Settings → n8n API) rồi dán vào frontend/.env.local.",
    );
  }
  const res = await fetch(`${baseUrl}/api/v1${path}`, {
    ...init,
    headers: {
      "X-N8N-API-KEY": apiKey!,
      "Content-Type": "application/json",
      ...(init?.headers ?? {}),
    },
    signal: AbortSignal.timeout(5000),
  });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new N8nApiError(
      res.status,
      `n8n API lỗi ${res.status}${text ? `: ${text}` : ""} — kiểm tra lại Workflow ID đã liên kết và API key.`,
    );
  }
  return res.json().catch(() => ({}));
}

// Tên nên đặt cho credential `httpHeaderAuth` giữ token webhook (README mục 4b). Chỉ dùng để
// chọn đúng khi n8n có nhiều credential cùng loại — có đúng 1 thì không cần trùng tên.
export const WEBHOOK_TOKEN_CREDENTIAL_NAME = "ANSER Webhook Token";

export type N8nCredentialIds = { smtp: string | null; httpHeaderAuth: string | null };

// Một lần gọi GET /credentials cho mọi loại credential route deploy cần gắn.
export async function findCredentialIds(): Promise<N8nCredentialIds> {
  const data = await n8nApiFetch(`/credentials`);
  const items: Array<{ id: string | number; type: string; name?: string }> = data.data ?? [];

  const smtp = items.find((c) => c.type === "smtp");

  // Không đoán khi có nhiều credential headerAuth mà không cái nào đúng tên: gắn nhầm token
  // của dịch vụ khác vào webhook còn tệ hơn không gắn (workflow sẽ không bật được và lỗi hiện ra).
  const headerAuths = items.filter((c) => c.type === "httpHeaderAuth");
  const headerAuth =
    headerAuths.find((c) => c.name === WEBHOOK_TOKEN_CREDENTIAL_NAME) ??
    (headerAuths.length === 1 ? headerAuths[0] : undefined);

  return {
    smtp: smtp ? String(smtp.id) : null,
    httpHeaderAuth: headerAuth ? String(headerAuth.id) : null,
  };
}

export type N8nTemplateNode = {
  type: string;
  parameters?: Record<string, unknown>;
  credentials?: Record<string, { id: string }>;
  [key: string]: unknown;
};

// Tự gán credential đã có trong n8n vào workflow mới tạo từ template — để thêm mẫu mới không
// phải vào n8n UI gán tay (chỉ cần tạo mỗi credential 1 lần). Node đã có credentials thì giữ nguyên.
// - node Gửi Email → SMTP
// - node Webhook đặt `authentication: "headerAuth"` → credential token webhook (#66)
export function attachCredentials(nodes: N8nTemplateNode[], ids: N8nCredentialIds): N8nTemplateNode[] {
  return nodes.map((node) => {
    if (node.credentials) return node;
    if (node.type === "n8n-nodes-base.emailSend" && ids.smtp) {
      return { ...node, credentials: { smtp: { id: ids.smtp } } };
    }
    if (
      node.type === "n8n-nodes-base.webhook" &&
      node.parameters?.authentication === "headerAuth" &&
      ids.httpHeaderAuth
    ) {
      return { ...node, credentials: { httpHeaderAuth: { id: ids.httpHeaderAuth } } };
    }
    return node;
  });
}

export async function listN8nWorkflows(): Promise<Array<{ id: string; name: string; active: boolean }>> {
  const data = await n8nApiFetch(`/workflows?limit=100`);
  const items: Array<{ id: string | number; name: string; active: boolean }> = data.data ?? [];
  return items.map((w) => ({ id: String(w.id), name: w.name, active: w.active }));
}

export async function createN8nWorkflow(input: {
  name: string;
  nodes: unknown;
  connections: unknown;
  settings?: unknown;
}): Promise<{ id: string }> {
  const data = await n8nApiFetch(`/workflows`, {
    method: "POST",
    body: JSON.stringify({ ...input, settings: input.settings ?? {} }),
  });
  return { id: String(data.id) };
}

export type N8nWorkflowNode = {
  id: string;
  name: string;
  type: string;
  parameters: Record<string, unknown>;
  [key: string]: unknown;
};
export type N8nWorkflowDetail = {
  name: string;
  nodes: N8nWorkflowNode[];
  connections: unknown;
  settings?: unknown;
};

function workflowPath(id: string): string {
  if (typeof id !== "string" || !id || /[^A-Za-z0-9_-]/.test(id)) {
    throw new Error("Workflow ID không hợp lệ.");
  }
  return `/workflows/${id}`;
}

export async function getN8nWorkflow(workflowId: string): Promise<N8nWorkflowDetail> {
  const data = await n8nApiFetch(workflowPath(workflowId));
  return { name: data.name, nodes: data.nodes, connections: data.connections, settings: data.settings };
}

export async function updateN8nWorkflow(workflowId: string, input: N8nWorkflowDetail): Promise<void> {
  await n8nApiFetch(workflowPath(workflowId), {
    method: "PUT",
    body: JSON.stringify({ ...input, settings: input.settings ?? {} }),
  });
}

export async function activateN8nWorkflow(workflowId: string) {
  return n8nApiFetch(`${workflowPath(workflowId)}/activate`, { method: "POST" }) as Promise<{
    active: boolean;
  }>;
}

export async function deactivateN8nWorkflow(workflowId: string) {
  return n8nApiFetch(`${workflowPath(workflowId)}/deactivate`, { method: "POST" }) as Promise<{
    active: boolean;
  }>;
}

export async function listN8nExecutions(workflowId: string, limit = 10): Promise<N8nExecutionSummary[]> {
  const data = await n8nApiFetch(`/executions?workflowId=${encodeURIComponent(workflowId)}&limit=${limit}`);
  const items: Array<{
    id: string | number;
    status?: string;
    finished?: boolean;
    mode?: string;
    startedAt?: string;
    stoppedAt?: string | null;
  }> = data.data ?? [];

  return items.map((exec) => ({
    id: exec.id,
    status: exec.status ?? (!exec.stoppedAt ? "running" : exec.finished ? "success" : "error"),
    mode: exec.mode,
    startedAt: exec.startedAt,
    stoppedAt: exec.stoppedAt,
  }));
}
