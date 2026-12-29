export function periodAmount(
  summary: { tổng_tiền_ảnh_hưởng?: number | null; số_phát_hiện_chưa_quy_ra_tiền?: number },
  findings: readonly { money_impact: number | null }[],
) {
  const missing = summary.số_phát_hiện_chưa_quy_ra_tiền ?? findings.filter((f) => f.money_impact == null).length;
  const total = missing > 0 && missing >= findings.length ? null : (summary.tổng_tiền_ảnh_hưởng ?? null);
  const note = missing ? `${total == null ? "" : "Tạm tính · "}${missing} khoản chưa quy ra tiền` : undefined;
  return { total, note };
}
