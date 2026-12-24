// Trình duyệt mở qua HTTP trong mạng nội bộ có thể thiếu randomUUID.
function newKey() {
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 15) | 64;
  bytes[8] = (bytes[8] & 63) | 128;
  const h = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  return [h.slice(0, 8), h.slice(8, 12), h.slice(12, 16), h.slice(16, 20), h.slice(20)].join("-");
}

// Mỗi form giữ một mã cho lần gửi chưa rõ kết quả. Không dùng nội dung làm mã:
// hai lần bán hợp lệ có thể giống hệt nhau.
export function createSender() {
  let pending: { url: string; body: string; key: string } | undefined;
  return async (url: string, init: RequestInit & { body: string }) => {
    if (init.method !== "POST") {
      const response = await fetch(url, init);
      return { response, recorded: response.ok };
    }
    if (!pending || pending.url !== url || pending.body !== init.body) {
      pending = { url, body: init.body, key: newKey() };
    }
    const attempt = pending;
    const response = await fetch(url, { ...init, headers: { ...init.headers, "Idempotency-Key": attempt.key } });
    // Mã này chỉ được dùng lại với đúng URL và nội dung cũ. Khi máy chủ xác nhận
    // đã ghi, tải lại sổ như lần lưu thành công. Các lỗi 409 khác vẫn hiện trên form.
    const recorded =
      response.ok || (response.status === 409 && response.headers.get("Idempotency-Replayed") === "true");
    if (recorded && pending === attempt) pending = undefined;
    return { response, recorded };
  };
}
