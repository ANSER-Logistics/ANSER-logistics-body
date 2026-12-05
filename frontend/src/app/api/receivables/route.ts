import { NextResponse } from "next/server";
import { requireSessionUser } from "@/server/session";
import { demQuaHan, listReceivables } from "@/server/store/receivables";

/**
 * `?chiDem=1`: chỉ số hoá đơn quá hạn cho chuông (cùng hình dạng `summary.overdue` của bản đầy đủ), không nạp danh sách.
 */
export async function GET(request: Request) {
  const { response } = await requireSessionUser();
  if (response) return response;
  if (new URL(request.url).searchParams.get("chiDem") === "1") {
    return NextResponse.json({ summary: { overdue: await demQuaHan() } });
  }
  return NextResponse.json(await listReceivables());
}
