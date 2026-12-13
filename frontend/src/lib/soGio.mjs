/**
 * Đọc số giờ người dùng gõ: "13", "13,5" (bàn phím tiếng Việt gõ dấu phẩy), "13.5".
 *
 * Không đọc được thì trả `null` để chỗ gọi BÁO LỖI. Tuyệt đối không đổi thành 0:
 * 0 giờ chờ nghĩa là "không tốn phí lưu ca", một khẳng định làm bảng xếp hạng
 * sai mà vẫn trông hợp lệ (R1).
 *
 * @param {unknown} chu
 * @param {number} [toiDa] trần của dịch vụ so giá (720 giờ cho giờ chờ)
 * @returns {number | null}
 */
export function docSoGio(chu, toiDa = 720) {
  if (typeof chu !== "string") return null;
  const s = chu.trim().replace(",", ".");
  if (!/^\d+(\.\d+)?$/.test(s)) return null;
  const n = Number(s);
  return Number.isFinite(n) && n >= 0 && n <= toiDa ? n : null;
}
