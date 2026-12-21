/** Excel dùng dấu chấm phẩy ở locale vi-VN. Giữ số âm dạng số, bảo vệ ô văn bản. */
export function csvCell(value: unknown): string {
  const raw = String(value ?? "");
  const formula = typeof value === "string" && /^(?:[\t\r\n]|\s*[=+\-@＝＋－＠])/.test(raw);
  const text = formula ? "'" + raw : raw;
  return /[";,\r\n]/.test(text) ? '"' + text.replace(/"/g, '""') + '"' : text;
}
