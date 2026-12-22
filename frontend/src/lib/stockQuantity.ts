/** Kiểm tra chuỗi trước khi đổi sang number để không mất phần lẻ ở sát giới hạn DB. */
export function validStockQuantity(value: unknown, allowZero = false): boolean {
  if (typeof value !== "number" && typeof value !== "string") return false;
  const raw = String(value).trim();
  // Nhận cả .5 và 2.7550, chỉ cho phép số 0 sau chữ số thập phân thứ ba.
  if (!/^(?:\d+|\d*\.\d{1,3}0*)$/.test(raw)) return false;
  const amount = Number(raw);
  return amount < 1e11 && (allowZero || amount > 0);
}

/** Cộng theo phần nghìn giống độ chính xác của cột quantity. */
export function sumStockQuantity(values: number[]) {
  return values.reduce((sum, value) => sum + Math.round(value * 1000), 0) / 1000;
}

export const openingStockError = "Tồn đầu phải từ 0 đến 99.999.999.999,999 và có tối đa 3 chữ số thập phân.";
export const quantityError = "Số lượng phải lớn hơn 0, dưới 100 tỷ và có tối đa 3 chữ số thập phân.";
