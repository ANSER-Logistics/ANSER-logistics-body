/** Đường dẫn lấy từ nguồn ngoài: chỉ cho thành liên kết khi là https. */
export function lienKetAnToan(url: string): string | undefined {
  return url.startsWith("https://") ? url : undefined;
}
