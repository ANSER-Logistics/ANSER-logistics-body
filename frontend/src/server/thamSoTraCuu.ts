import { dauNgayHomSauVN, dauNgayVN } from "@/lib/ngayVN";
import type { KhoangTraCuu } from "@/server/store/history";

/** Đọc `from`, `to`, `q`, `page`, `pageSize`, `warehouseIds` của hai route lịch sử. */
export function docThamSoTraCuu(
  params: URLSearchParams,
): { loc: KhoangTraCuu; loi?: undefined } | { loc?: undefined; loi: string } {
  const from = params.get("from") || undefined;
  const to = params.get("to") || undefined;
  const tu = from ? dauNgayVN(from) : undefined;
  const truoc = to ? dauNgayHomSauVN(to) : undefined;
  if (tu === null || truoc === null) return { loi: "Ngày phải có dạng YYYY-MM-DD." };
  if (from && to && from > to) return { loi: "Ngày bắt đầu đang sau ngày kết thúc." };

  const so = (ten: string, macDinh: number, toiDa: number) => {
    const n = Number(params.get(ten) ?? macDinh);
    return Number.isInteger(n) && n >= 1 ? Math.min(n, toiDa) : macDinh;
  };

  const kho = params.get("warehouseIds");
  return {
    loc: {
      tu,
      truoc,
      tuKhoa: params.get("q") ?? undefined,
      warehouseIds: kho ? kho.split(",").filter(Boolean) : undefined,
      trang: so("page", 1, 1_000_000),
      moiTrang: so("pageSize", 50, 200),
    },
  };
}
