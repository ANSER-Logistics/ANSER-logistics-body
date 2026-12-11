/** A positive quantity representable in the database's numeric(14,3) column. */
export function validSalesQuantity(value: unknown): boolean {
  if (typeof value !== "number" && typeof value !== "string") return false;
  return /^\d{1,11}(?:\.\d{1,3})?$/.test(String(value)) && Number(value) > 0;
}
