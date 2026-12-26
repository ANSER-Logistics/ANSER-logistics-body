import { NextResponse } from "next/server";
import { MAX_TOTAL_BYTES, PART_NAMES, megabytes } from "@/lib/healthReport";
import { startHealthReport } from "@/server/brain";
import { requireSessionUser } from "@/server/session";
import { healthReportError, healthReportIdentity, noWarehouse } from "./shared";

/**
 * Nộp tệp Excel để Brain lập báo cáo khám sổ chạy nền (Body#267).
 * Tệp chỉ đi qua bộ nhớ sang Brain: không lưu vào DB, không ghi nội dung vào nhật ký.
 */

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const TEXT_LIMITS = { company_name: 200, codes_to_count: 2000 } as const;
const DATE_FIELDS = ["report_date", "documents_until"] as const;

const bad = (message: string, status = 400) => NextResponse.json({ message }, { status });

export async function POST(request: Request) {
  const { user, response } = await requireSessionUser();
  if (response) return response;

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return bad("Cần gửi dạng multipart/form-data kèm tệp Excel.");
  }

  // Chỉ chuyển tiếp các phần có trong hợp đồng: Brain từ chối phần lạ.
  const forward = new FormData();
  let total = 0;
  for (const part of PART_NAMES) {
    const file = form.get(part);
    if (file instanceof File && file.size > 0) {
      total += file.size;
      forward.append(part, file, file.name);
    }
  }
  if (total === 0) return bad("Chưa chọn tệp nào.");
  if (total > MAX_TOTAL_BYTES) {
    return bad(`Các tệp nặng tổng cộng ${megabytes(total)} MB, tối đa 5 MB. Bỏ bớt tệp rồi lập lại.`, 413);
  }

  for (const [field, limit] of Object.entries(TEXT_LIMITS)) {
    const value = String(form.get(field) ?? "").trim();
    if (value.length > limit) return bad(`Ô nhập quá dài (tối đa ${limit} ký tự).`);
    if (value) forward.append(field, value);
  }
  for (const field of DATE_FIELDS) {
    const value = String(form.get(field) ?? "").trim();
    if (value && !DATE.test(value)) return bad("Ngày không hợp lệ.");
    if (value) forward.append(field, value);
  }

  const identity = await healthReportIdentity(user.id);
  if (!identity) return noWarehouse();

  try {
    const accepted = await startHealthReport(forward, identity);
    return NextResponse.json(
      { taskId: accepted.task_id, pollAfterS: accepted.poll_after_s, expiresAfterS: accepted.expires_after_s },
      { status: 202 },
    );
  } catch (error) {
    return healthReportError(error);
  }
}
