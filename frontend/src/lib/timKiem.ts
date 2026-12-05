/**
 * Tìm kiếm kiểu người dùng gõ: không cần dấu, không cần đúng thứ tự từ.
 *
 * "tl 46 dau" phải ra "Dầu thuỷ lực AW46" có mã DN-TL-46; số điện thoại gõ liền
 * phải khớp số lưu có dấu chấm hay khoảng trắng.
 *
 * Lọc ở máy chủ sau khi đọc danh sách: danh mục cỡ vài trăm đến vài nghìn dòng,
 * chưa đáng thêm extension `unaccent` và một migration cho Postgres.
 */

/** Bỏ dấu tiếng Việt, hạ chữ thường, gộp khoảng trắng. */
export function boDau(chuoi: string): string {
  return chuoi
    .normalize("NFD")
    .replace(/\p{Mn}/gu, "")
    .replace(/đ/gi, "d")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Mọi từ trong `tuKhoa` đều phải xuất hiện ở một trong các trường.
 * Từ toàn chữ số còn được so với từng trường đã bỏ hết ký tự không phải số.
 * Từ khoá rỗng thì khớp tất cả.
 */
export function khopTuKhoa(
  tuKhoa: string,
  ...truong: (string | null | undefined)[]
): boolean {
  const cacTu = boDau(tuKhoa).split(" ").filter(Boolean);
  if (cacTu.length === 0) return true;

  const chu = truong.map((t) => boDau(t ?? ""));
  const so = chu.map((t) => t.replace(/\D/g, ""));
  return cacTu.every(
    (tu) =>
      chu.some((t) => t.includes(tu)) || (/^\d+$/.test(tu) && so.some((t) => t.includes(tu))),
  );
}
