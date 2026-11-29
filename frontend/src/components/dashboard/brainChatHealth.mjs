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
