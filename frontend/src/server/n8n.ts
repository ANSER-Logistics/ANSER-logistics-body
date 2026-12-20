// issue #66 — chỉ Body gọi được webhook n8n. Node Webhook dùng credential
// `httpHeaderAuth` cùng giá trị này (gắn lúc deploy template, xem
// api/automation/rules/deploy/route.ts); thiếu biến môi trường thì KHÔNG gửi
// header — đúng lúc n8n chưa đặt header auth (dev cũ/chưa deploy lại template).
export function webhookAuthHeaders(): Record<string, string> {
  const token = process.env.N8N_WEBHOOK_TOKEN;
  return token ? { "X-Webhook-Token": token } : {};
}

// n8n tắt/chưa cấu hình không được làm hỏng luồng nghiệp vụ chính (vd tạo khách hàng) —
// mọi lỗi ở đây chỉ log lại, không throw.
export async function triggerN8nWebhook(path: string, payload: unknown) {
  const base = process.env.N8N_WEBHOOK_URL;
  if (!base) return;

  try {
    const res = await fetch(`${base}/${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...webhookAuthHeaders() },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(3000),
    });
    // fetch không throw khi n8n trả 404/500 (vd workflow chưa bật) — không log thì không ai biết.
    if (!res.ok) console.error(`[n8n] Webhook "${path}" trả HTTP ${res.status}`);
  } catch (error) {
    console.error(`[n8n] Không gọi được webhook "${path}":`, error);
  }
}
