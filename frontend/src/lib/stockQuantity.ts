/** Kiểm tra chuỗi trước khi đổi sang number để không mất phần lẻ ở sát giới hạn DB. */
export function validStockQuantity(value: unknown, allowZero = false): boolean {
  if (typeof value !== "number" && typeof value !== "string") return false;
  const raw = String(value).trim();
  if (!/^\d+(?:\.\d{1,3})?$/.test(raw)) return false;
  const amount = Number(raw);
  return amount < 1e11 && (allowZero || amount > 0);
}

export const openingStockError = "Tồn đầu phải từ 0 đến 99.999.999.999,999 và có tối đa 3 chữ số thập phân.";
export const quantityError = "Số lượng phải lớn hơn 0, dưới 100 tỷ và có tối đa 3 chữ số thập phân.";
