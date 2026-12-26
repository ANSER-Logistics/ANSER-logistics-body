import { NextResponse } from "next/server";
import { BrainError, getHealthReport } from "@/server/brain";
import { requireSessionUser } from "@/server/session";
import { healthReportError, healthReportIdentity, noWarehouse } from "../shared";

// Mã việc đi vào đường dẫn gọi Brain nên chỉ nhận chữ, số và gạch nối.
const TASK_ID = /^[A-Za-z0-9-]{8,64}$/;

const expired = () => NextResponse.json({ message: "Báo cáo đã hết hạn, vui lòng lập lại." }, { status: 404 });

export async function GET(_request: Request, { params }: { params: Promise<{ taskId: string }> }) {
  const { user, response } = await requireSessionUser();
  if (response) return response;

  const { taskId } = await params;
  if (!TASK_ID.test(taskId)) return expired();

  const identity = await healthReportIdentity(user.id);
  if (!identity) return noWarehouse();

  try {
    const state = await getHealthReport(taskId, identity);
    return NextResponse.json(state, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    // Brain trả 404 cho mã không có, đã hết hạn, hoặc của người khác.
    if (error instanceof BrainError && error.status === 404) return expired();
    return healthReportError(error);
  }
}
