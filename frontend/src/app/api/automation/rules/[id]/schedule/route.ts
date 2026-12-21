import { NextResponse } from "next/server";
import { requireAdminUser } from "@/server/session";
import { getRule } from "@/server/store/automation";
import { getN8nWorkflow, isN8nApiConfigured, updateN8nWorkflow, type N8nWorkflowNode } from "@/server/n8nApi";

// Giống ANSER Flask (routes/n8n_api.py sync_report_hour/sync_daily_report_hour): đổi giờ/ngày
// chạy báo cáo ở đây sẽ tự cập nhật thẳng node Schedule Trigger của workflow đã tạo trong n8n —
// không cần vào n8n UI sửa tay.
function buildInterval(type: string, hour: number, day?: number) {
  if (type === "sales_report_weekly") {
    return [{ field: "weeks", weeksInterval: 1, triggerAtDay: [day ?? 1], triggerAtHour: hour, triggerAtMinute: 0 }];
  }
  if (type === "sales_report_monthly") {
    return [
      { field: "months", monthsInterval: 1, triggerAtDayOfMonth: day ?? 1, triggerAtHour: hour, triggerAtMinute: 0 },
    ];
  }
  return [{ field: "days", daysInterval: 1, triggerAtHour: hour, triggerAtMinute: 0 }];
}

function docSoNguyen(value: unknown): number {
  if (typeof value === "number") return value;
  if (typeof value === "string" && value.trim()) return Number(value);
  return NaN;
}

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { response } = await requireAdminUser();
  if (response) return response;

  const { id } = await params;
  const body = await request.json().catch(() => ({}));
  const hour = docSoNguyen(body?.hour);
  const day = body?.day !== undefined ? docSoNguyen(body.day) : undefined;

  if (!Number.isInteger(hour) || hour < 0 || hour > 23) {
    return NextResponse.json({ message: "Giờ chạy không hợp lệ (0-23)." }, { status: 400 });
  }

  const rule = await getRule(id);
  if (!rule) {
    return NextResponse.json({ message: "Không tìm thấy quy tắc." }, { status: 404 });
  }
  if (!["sales_report_daily", "sales_report_weekly", "sales_report_monthly"].includes(rule.type)) {
    return NextResponse.json({ message: "Quy tắc này không hỗ trợ đặt lịch chạy." }, { status: 400 });
  }
  if (rule.type === "sales_report_weekly" && day !== undefined && (!Number.isInteger(day) || day < 0 || day > 6)) {
    return NextResponse.json({ message: "Ngày trong tuần không hợp lệ (0-6)." }, { status: 400 });
  }
  if (rule.type === "sales_report_monthly" && day !== undefined && (!Number.isInteger(day) || day < 1 || day > 28)) {
    return NextResponse.json({ message: "Ngày trong tháng không hợp lệ (1-28)." }, { status: 400 });
  }
  if (!rule.n8nWorkflowId) {
    return NextResponse.json({ message: "Quy tắc này chưa được thêm từ Templates." }, { status: 400 });
  }
  if (!isN8nApiConfigured()) {
    return NextResponse.json({ message: "Tự động hoá chưa được thiết lập." }, { status: 400 });
  }

  try {
    const workflow = await getN8nWorkflow(rule.n8nWorkflowId);
    if (!workflow.nodes.some((node) => node.type === "n8n-nodes-base.scheduleTrigger")) {
      return NextResponse.json(
        { message: "Workflow chưa có Schedule Trigger. Kiểm tra cấu hình n8n." },
        { status: 409 },
      );
    }
    const nodes = workflow.nodes.map((node: N8nWorkflowNode) =>
      node.type === "n8n-nodes-base.scheduleTrigger"
        ? { ...node, parameters: { ...node.parameters, rule: { interval: buildInterval(rule.type, hour, day) } } }
        : node,
    );
    await updateN8nWorkflow(rule.n8nWorkflowId, {
      name: workflow.name,
      nodes,
      connections: workflow.connections,
      settings: workflow.settings,
    });
    return NextResponse.json({ message: "Đã cập nhật lịch chạy." });
  } catch (error) {
    return NextResponse.json(
      { message: error instanceof Error ? error.message : "Không cập nhật được lịch chạy." },
      { status: 502 },
    );
  }
}

function inRange(value: unknown, min: number, max: number): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= min && value <= max;
}

// Chỉ mở lịch mà form biểu diễn được, tránh làm mất các mốc chạy tuỳ chỉnh.
function readSchedule(type: string, nodes: N8nWorkflowNode[]) {
  const triggers = nodes.filter((node) => node.type === "n8n-nodes-base.scheduleTrigger");
  if (triggers.length !== 1) return null;
  const rule = triggers[0].parameters.rule as { interval?: unknown } | undefined;
  const intervals = rule?.interval;
  if (!Array.isArray(intervals) || intervals.length !== 1 || !intervals[0]) return null;
  const interval: Record<string, unknown> = intervals[0];
  const hour = interval.triggerAtHour;
  if (!inRange(hour, 0, 23) || (interval.triggerAtMinute ?? 0) !== 0) return null;
  if (type === "sales_report_monthly" && interval.field === "months" && (interval.monthsInterval ?? 1) === 1) {
    const day = interval.triggerAtDayOfMonth;
    return inRange(day, 1, 28) ? { hour, day } : null;
  }
  if (type === "sales_report_weekly" && interval.field === "weeks" && (interval.weeksInterval ?? 1) === 1) {
    const days = interval.triggerAtDay;
    return Array.isArray(days) && days.length === 1 && inRange(days[0], 0, 6) ? { hour, day: days[0] } : null;
  }
  if (
    type === "sales_report_daily" &&
    ((interval.field === "hours" && interval.hoursInterval === 24) ||
      (interval.field === "days" && (interval.daysInterval ?? 1) === 1))
  )
    return { hour };
  return null;
}

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { response } = await requireAdminUser();
  if (response) return response;
  const { id } = await params;
  const rule = await getRule(id);
  if (!rule) return NextResponse.json({ message: "Không tìm thấy quy tắc." }, { status: 404 });
  if (!rule.n8nWorkflowId || !isN8nApiConfigured())
    return NextResponse.json({ message: "Chưa kết nối quy tắc với n8n." }, { status: 400 });
  try {
    const workflow = await getN8nWorkflow(rule.n8nWorkflowId);
    const schedule = readSchedule(rule.type, workflow.nodes);
    if (!schedule)
      return NextResponse.json(
        { message: "Không thể sửa lịch này tại đây. Vui lòng kiểm tra lịch trong n8n." },
        { status: 409 },
      );
    return NextResponse.json(schedule, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ message: "Không đọc được lịch từ n8n. Hãy thử lại." }, { status: 502 });
  }
}
