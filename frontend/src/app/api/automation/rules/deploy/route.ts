import fs from "node:fs";
import path from "node:path";
import { NextResponse } from "next/server";
import { requireAdminUser } from "@/server/session";
import { createRule, listRules, updateRule } from "@/server/store/automation";
import {
  activateN8nWorkflow,
  attachCredentials,
  createN8nWorkflow,
  findCredentialIds,
  isN8nApiConfigured,
  listN8nWorkflows,
  type N8nCredentialIds,
  type N8nTemplateNode,
} from "@/server/n8nApi";

const NO_CREDENTIALS: N8nCredentialIds = { smtp: null, httpHeaderAuth: null };

// Mỗi template khớp với đúng 1 file JSON trong frontend/n8n-workflows/ — báo cáo doanh số tách
// 3 loại riêng (ngày/tuần/tháng, giống 3 cấu hình giờ chạy report của ANSER Flask) vì mỗi loại
// là 1 workflow n8n riêng với lịch chạy khác nhau, không gộp chung 1 rule được.
const TEMPLATE_META: Record<string, { name: string; file: string; thresholdQty?: number }> = {
  low_stock_alert: { name: "Cảnh báo tồn kho thấp", file: "low_stock_alert.json", thresholdQty: 20 },
  sales_report_daily: { name: "Báo cáo doanh số hàng ngày", file: "daily_sales_report.json" },
  sales_report_weekly: { name: "Báo cáo doanh số hàng tuần", file: "weekly_sales_report.json" },
  sales_report_monthly: { name: "Báo cáo doanh số hàng tháng", file: "monthly_sales_report.json" },
  customer_welcome: { name: "Chào mừng khách hàng mới", file: "new_customer_welcome.json" },
};

// Giống cách ANSER Flask làm (routes/n8n_api.py deploy_template()): không bắt người dùng nhập
// tay Workflow ID — tự tìm workflow đã tồn tại trong n8n theo tên, không có thì tự tạo qua
// n8n API từ file template, rồi lưu ID vào rule của app luôn.
export async function POST(request: Request) {
  const { response } = await requireAdminUser();
  if (response) return response;

  const { type } = await request.json().catch(() => ({}));
  const meta = TEMPLATE_META[type];
  if (!meta) {
    return NextResponse.json({ message: "Loại template không hợp lệ." }, { status: 400 });
  }

  const rules = await listRules();
  const existingRule = rules.find((r) => r.type === type);

  if (!isN8nApiConfigured()) {
    if (existingRule) {
      return NextResponse.json({ rule: existingRule, created: false, n8nLinked: false });
    }
    const rule = await createRule({ name: meta.name, type, thresholdQty: meta.thresholdQty, enabled: true });
    return NextResponse.json({ rule, created: true, n8nLinked: false });
  }

  let template: { name: string; nodes: unknown; connections: unknown; settings?: unknown };
  try {
    const raw = fs.readFileSync(path.join(process.cwd(), "n8n-workflows", meta.file), "utf-8");
    template = JSON.parse(raw);
  } catch {
    return NextResponse.json({ message: `Không đọc được file template n8n-workflows/${meta.file}.` }, { status: 500 });
  }

  try {
    const existingWorkflows = await listN8nWorkflows();
    let workflowId = existingWorkflows.find((w) => w.name === template.name)?.id;
    const createdInN8n = !workflowId;

    if (!workflowId) {
      // Không đọc được danh sách credential thì vẫn tạo workflow; workflow cần credential sẽ
      // không bật được và `activated: false` phản ánh đúng điều đó.
      const credentialIds = await findCredentialIds().catch(() => NO_CREDENTIALS);
      const created = await createN8nWorkflow({
        name: template.name,
        nodes: attachCredentials(template.nodes as N8nTemplateNode[], credentialIds),
        connections: template.connections,
        settings: template.settings,
      });
      workflowId = created.id;
    }

    let activated = false;
    try {
      const result = await activateN8nWorkflow(workflowId);
      activated = Boolean(result.active);
    } catch {
      // Có thể workflow cần gán credential SMTP thủ công trước khi bật được — không chặn liên kết,
      // chỉ phản ánh đúng trạng thái thật (enabled = activated) để không lệch với n8n.
    }

    const rule = existingRule
      ? await updateRule(existingRule.id, { n8nWorkflowId: workflowId, enabled: activated })
      : await createRule({
          name: meta.name,
          type,
          thresholdQty: meta.thresholdQty,
          enabled: activated,
          n8nWorkflowId: workflowId,
        });

    return NextResponse.json({ rule, created: createdInN8n, n8nLinked: true, activated });
  } catch (error) {
    return NextResponse.json(
      { message: error instanceof Error ? error.message : "Không gọi được n8n." },
      { status: 502 },
    );
  }
}
