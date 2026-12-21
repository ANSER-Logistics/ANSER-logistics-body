export function carrierKey(declared: string, rows: { nha_xe: string }[]) {
  if (declared.trim()) return declared.trim();
  const carriers = new Set(rows.map((row) => row.nha_xe?.trim()).filter(Boolean));
  return [...carriers].sort().join(" / ");
}
