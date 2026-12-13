/**
 * Lời lỗi dễ đọc từ phản hồi lỗi của các route /api/ai/*.
 *
 * Route trả `{ error, kind, detail }` khi Brain từ chối: `error` chỉ là nhãn
 * ("brain_unavailable"), lời thật nằm ở `detail`, và với lỗi kiểm đầu vào của
 * Brain thì `detail` là một chuỗi JSON của pydantic. Đọc `error` trước thì mọi
 * lỗi 4xx của Brain (tổng không khớp, ngày sai) chỉ hiện nhãn đó.
 */
export async function docLoiBrain(r: Response, nhanDichVu = "dịch vụ AI"): Promise<string> {
  const d = (await r.json().catch(() => ({}))) as {
    kind?: unknown;
    detail?: unknown;
    error?: unknown;
    message?: unknown;
  };
  if (d.kind === "unreachable" || d.kind === "timeout" || d.kind === "not_configured") {
    return `Chưa nối được ${nhanDichVu}.`;
  }
  let ly: unknown = d.detail ?? d.error ?? d.message ?? `Lỗi ${r.status}`;
  if (typeof ly === "string") {
    try {
      const x = (JSON.parse(ly) as { detail?: unknown }).detail;
      if (typeof x === "string") ly = x;
      else if (Array.isArray(x)) {
        const loc = (x[0] as { loc?: unknown[] } | undefined)?.loc;
        const o = Array.isArray(loc) ? loc.slice(1).join(".") : "";
        ly = o ? `Có ô nhập không hợp lệ: ${o}.` : "Có ô nhập không hợp lệ.";
      }
    } catch {
      // Không phải JSON thì giữ nguyên câu.
    }
  }
  return typeof ly === "string" ? ly : `Lỗi ${r.status}`;
}
