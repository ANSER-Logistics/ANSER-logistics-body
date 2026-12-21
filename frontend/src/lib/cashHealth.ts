export function knownTotal(values: (number | null | undefined)[]) {
  if (!values.length) return null;
  let total = 0;
  for (const value of values) {
    if (value == null || !Number.isFinite(value)) return null;
    total += value;
  }
  return total;
}

export function workingCapital(receivable: number | null, inventory: number | null, payable: number | null) {
  if (receivable === null || inventory === null || payable === null) return null;
  return receivable + inventory - payable;
}

export function partnerKind(role: string) {
  if (role === "khách hàng") return "customer";
  if (role === "nhà cung cấp") return "supplier";
  return null;
}
