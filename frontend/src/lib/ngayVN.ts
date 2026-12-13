/**
 * Ngày theo giờ Việt Nam (UTC+7, không đổi giờ mùa hè).
 *
 * Phiếu lúc 00:30 sáng ở Việt Nam mang ngày UTC của hôm trước: lọc theo ngày mà
 * so bằng UTC thì lệch một ngày ở đầu và cuối khoảng.
 */

const BAY_GIO_MS = 7 * 60 * 60 * 1000;
const MOT_NGAY_MS = 24 * 60 * 60 * 1000;

/** Thời điểm 00:00 giờ Việt Nam của ngày `YYYY-MM-DD`; `null` nếu không phải ngày thật. */
export function dauNgayVN(ngay: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ngay);
  if (!m) return null;
  const [, n, t, d] = m.map(Number);
  const utc = Date.UTC(n, t - 1, d);
  const kiem = new Date(utc);
  if (kiem.getUTCFullYear() !== n || kiem.getUTCMonth() !== t - 1 || kiem.getUTCDate() !== d) {
    return null;
  }
  return new Date(utc - BAY_GIO_MS);
}

/** Thời điểm 00:00 giờ Việt Nam của ngày LIỀN SAU — dùng làm cận trên mở. */
export function dauNgayHomSauVN(ngay: string): Date | null {
  const dau = dauNgayVN(ngay);
  return dau ? new Date(dau.getTime() + MOT_NGAY_MS) : null;
}

/** Ngày `YYYY-MM-DD` theo giờ Việt Nam của một thời điểm. */
export function ngayCuaVN(thoiDiem: Date | string | number): string {
  return new Date(new Date(thoiDiem).getTime() + BAY_GIO_MS).toISOString().slice(0, 10);
}

/** Cộng/trừ ngày trên chuỗi `YYYY-MM-DD`. */
export function congNgay(ngay: string, soNgay: number): string {
  const dau = dauNgayVN(ngay);
  if (!dau) throw new Error(`Ngày không hợp lệ: ${ngay}`);
  return ngayCuaVN(dau.getTime() + soNgay * MOT_NGAY_MS);
}
