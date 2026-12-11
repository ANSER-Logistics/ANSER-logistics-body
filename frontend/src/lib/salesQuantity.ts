/** A positive quantity representable in the database's numeric(14,3) column. */
export function validSalesQuantity(value: unknown): boolean {
  if (typeof value !== "number" && typeof value !== "string") return false;
  return /^\d{1,11}(?:\.\d{1,3})?$/.test(String(value)) && Number(value) > 0;
}

/** Đơn giá nguyên đồng. Làm tròn từng dòng tới đồng gần nhất, nửa đồng làm tròn lên. */
export function salesLineTotal(unitPrice: number, quantity: number): number {
  return Math.floor((unitPrice * Math.round(quantity * 1000) + 500) / 1000);
}
