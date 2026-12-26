import { NextResponse } from "next/server";
import { BrainError, brainErrorToHttp, type BrainIdentity } from "@/server/brain";
import { firstWarehouse } from "@/server/store/warehouses";

/** Danh tính gửi Brain lấy hoàn toàn ở server: người từ phiên, cửa hàng từ DB. */
export async function healthReportIdentity(userId: string): Promise<BrainIdentity | undefined> {
  const warehouse = await firstWarehouse();
  return warehouse ? { userId, warehouseId: warehouse.id } : undefined;
}

export const noWarehouse = () => NextResponse.json({ message: "Chưa có kho nào." }, { status: 409 });

const MESSAGES = {
  not_configured: "Chưa cấu hình máy khám sổ. Báo cho người quản trị.",
  unreachable: "Không liên lạc được máy khám sổ. Thử lại sau.",
  timeout: "Máy khám sổ trả lời quá lâu. Thử lại sau.",
  overloaded: "Máy đang bận lập báo cáo khác. Thử lại sau ít phút.",
  not_ready: "Máy khám sổ chưa sẵn sàng. Báo cho người quản trị.",
  unauthorized: "Máy khám sổ từ chối kết nối. Báo cho người quản trị.",
  bad_response: "Máy khám sổ trả lời không đọc được. Thử lại sau.",
  server_error: "Máy khám sổ gặp lỗi. Thử lại sau.",
} as const;

/**
 * Lỗi Brain thành `{ message }` tiếng Việt. Chỉ giữ nguyên văn câu của Brain khi nó nói về
 * dữ liệu người dùng gửi (4xx); các loại khác có thể lộ địa chỉ nội bộ.
 */
export function healthReportError(error: unknown) {
  const { status, headers, body } = brainErrorToHttp(error);
  const sent = error instanceof BrainError && error.kind === "bad_request" ? error.status : undefined;
  // Không ghi nội dung lỗi: có thể chứa dữ liệu trong sổ của khách.
  console.error("health-report: Brain lỗi", body.kind, sent ?? status);

  const message =
    body.kind === "bad_request" ? (sent === 403 ? MESSAGES.unauthorized : body.detail) : MESSAGES[body.kind];
  return NextResponse.json(
    { message, ...(body.retry_after_s ? { retry_after_s: body.retry_after_s } : {}) },
    { status: sent === 413 || sent === 422 ? sent : sent === 403 ? 502 : status, headers },
  );
}
