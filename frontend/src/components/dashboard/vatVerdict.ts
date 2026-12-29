export function vatVerdict(s: {
  số_mã: number;
  chưa_gắn_cờ: number;
  không_tra_được: number;
  "tra_ra_10%": number;
  "tra_ra_8%": number;
}) {
  if (!s.số_mã) return { complete: false, message: "Không có mã hàng để kiểm tra. Hãy kiểm tra lại tệp danh mục." };
  if (s.chưa_gắn_cờ || s.không_tra_được || s["tra_ra_10%"] || s["tra_ra_8%"] !== s.số_mã)
    return {
      complete: false,
      message:
        "Chưa thể kết luận cho toàn bộ danh mục. Kế toán cần kiểm tra các mã còn thiếu cờ thuế hoặc chưa xác nhận thuế suất.",
    };
  return { complete: true, message: `Không phát hiện bất thường trong ${s.số_mã} mã đã kiểm tra.` };
}
