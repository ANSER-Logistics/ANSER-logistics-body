// Header n8n kiểm ở node Webhook (`authentication: "headerAuth"`). Giá trị phải khớp với
// credential `httpHeaderAuth` tạo trong n8n UI (xem n8n-workflows/README.md mục 4b).
export const N8N_WEBHOOK_TOKEN_HEADER = "X-Webhook-Token";

// Mọi lời gọi webhook n8n từ Body đi qua đây để không chỗ nào quên gắn token.
// Chưa đặt N8N_WEBHOOK_TOKEN thì vẫn gửi (không có header): n8n sẽ từ chối với 403 và lỗi
// hiện ra ở log/route gọi, thay vì app tự im lặng bỏ qua lời gọi.
export function n8nWebhookHeaders(): Record<string, string> {
  const token = process.env.N8N_WEBHOOK_TOKEN;
  return {
    "Content-Type": "application/json",
    ...(token ? { [N8N_WEBHOOK_TOKEN_HEADER]: token } : {}),
  };
}

// n8n tắt/chưa cấu hình không được làm hỏng luồng nghiệp vụ chính (vd tạo khách hàng) —
// mọi lỗi ở đây chỉ log lại, không throw.
export async function triggerN8nWebhook(path: string, payload: unknown) {
  const base = process.env.N8N_WEBHOOK_URL;
  if (!base) return;

  try {
    const res = await fetch(`${base}/${path}`, {
      method: "POST",
      headers: n8nWebhookHeaders(),
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(3000),
    });
    // fetch không throw khi n8n trả 404/500 (vd workflow chưa bật) — không log thì không ai biết.
    if (!res.ok) console.error(`[n8n] Webhook "${path}" trả HTTP ${res.status}`);
  } catch (error) {
    console.error(`[n8n] Không gọi được webhook "${path}":`, error);
  }
}
