export const CHAT_OFF_MESSAGE =
  "Trò chuyện cần mô hình ngôn ngữ, hiện đang tắt. Các công cụ kiểm sổ và báo cáo vẫn dùng được.";

/** @returns {Promise<"off" | "ready" | "unknown">} */
export async function readChatHealth() {
  try {
    const response = await fetch("/api/ai/health", {
      cache: "no-store",
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) return "unknown";
    const health = await response.json();
    if (health?.configured === false || health?.ok === false || health?.engine_ready === false) return "off";
    return health?.engine_ready === true ? "ready" : "unknown";
  } catch {
    // Chưa đọc được health thì giữ đường xử lý lỗi hiện có của /chat.
    return "unknown";
  }
}

/**
 * Brain chạy không có mô hình (chế độ phát triển) trả câu giả có khoá `mock_response`, có khi là chuỗi JSON,
 * có khi là object. `engine_ready` có thể đã thành `true` sau một lời gọi AI khác nên khoá theo health không đủ.
 * @param {unknown} reply
 */
export function isMockReply(reply) {
  if (typeof reply === "string") return reply.includes("mock_response");
  return typeof reply === "object" && reply !== null && "mock_response" in reply;
}
