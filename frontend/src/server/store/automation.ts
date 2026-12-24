import { desc, eq, inArray, isNull, or, sql } from "drizzle-orm";
import { db } from "@/server/db/client";
import { automationRules } from "@/server/db/schema";
import { listProducts, LOW_STOCK_THRESHOLD } from "@/server/store/products";

export type AutomationRule = typeof automationRules.$inferSelect;

export async function listRules(warehouseIds?: string[], reader: Pick<typeof db, "select"> = db) {
  return reader
    .select()
    .from(automationRules)
    .where(
      warehouseIds
        ? or(isNull(automationRules.warehouseId), inArray(automationRules.warehouseId, warehouseIds))
        : undefined,
    )
    .orderBy(desc(automationRules.createdAt));
}

export async function createRule(input: {
  name: string;
  type?: string;
  thresholdQty?: number;
  categoryId?: string | null;
  warehouseId?: string;
  enabled?: boolean;
  n8nWorkflowId?: string;
}) {
  const type = input.type ?? "low_stock_alert";
  const rows = await db
    .insert(automationRules)
    .values({
      name: input.name,
      type,
      // Ngưỡng/danh mục chỉ có ý nghĩa với rule tồn kho — các loại khác (báo cáo doanh số,
      // chào khách hàng mới) chỉ là dòng đánh dấu "đã triển khai qua n8n", không dùng threshold.
      thresholdQty: type === "low_stock_alert" ? (input.thresholdQty ?? LOW_STOCK_THRESHOLD) : null,
      categoryId: input.categoryId ?? null,
      warehouseId: input.warehouseId,
      enabled: input.enabled ?? true,
      n8nWorkflowId: input.n8nWorkflowId,
    })
    .returning();
  return rows[0];
}

export async function updateRule(
  id: string,
  patch: Partial<{
    name: string;
    thresholdQty: number;
    categoryId: string | null;
    warehouseId: string | null;
    enabled: boolean;
    n8nWorkflowId: string | null;
  }>,
) {
  // Drizzle ném "No values to set" với .set({}) — patch rỗng thì trả bản ghi hiện tại thay vì 500.
  if (Object.values(patch).every((v) => v === undefined)) return getRule(id);
  const rows = await db.update(automationRules).set(patch).where(eq(automationRules.id, id)).returning();
  return rows[0];
}

export async function getRule(id: string) {
  const rows = await db.select().from(automationRules).where(eq(automationRules.id, id));
  return rows[0];
}

export async function deleteRule(id: string, stopWorkflow: (workflowId: string) => Promise<void>) {
  await db.transaction(async (tx) => {
    // Tuần tự hoá các lần xoá và chuyển liên kết. Các truy vấn đọc vẫn chạy được.
    await tx.execute(sql`LOCK TABLE automation_rules IN SHARE ROW EXCLUSIVE MODE`);
    const rules = await tx.select().from(automationRules);
    const target = rules.find((rule) => rule.id === id);
    if (!target) return;
    const workflowId = target.n8nWorkflowId;
    if (workflowId && !rules.some((rule) => rule.id !== id && rule.n8nWorkflowId === workflowId)) {
      // Giữ liên kết để lần xoá ngưỡng cuối vẫn dừng được workflow.
      const successor =
        target.type === "low_stock_alert"
          ? rules.find((rule) => rule.type === "low_stock_alert" && rule.enabled && !rule.n8nWorkflowId)
          : undefined;
      if (successor) {
        await tx.update(automationRules).set({ n8nWorkflowId: workflowId }).where(eq(automationRules.id, successor.id));
      } else {
        await stopWorkflow(workflowId);
      }
    }
    await tx.delete(automationRules).where(eq(automationRules.id, id));
  });
}

export type AutomationAlert = {
  ruleId: string;
  ruleName: string;
  productId: string;
  productCode: string;
  productName: string;
  stock: number;
  thresholdQty: number;
};

export async function evaluateAlerts(
  warehouseIds?: string[],
  reader: Pick<typeof db, "select"> = db,
): Promise<AutomationAlert[]> {
  const rules = (await listRules(warehouseIds, reader)).filter(
    (rule) => rule.enabled && rule.type === "low_stock_alert",
  );
  if (rules.length === 0) return [];

  const products = await listProducts({ warehouseIds }, reader);
  const alerts: AutomationAlert[] = [];

  for (const rule of rules) {
    const threshold = rule.thresholdQty ?? LOW_STOCK_THRESHOLD;
    const matching = products.filter(
      (product) =>
        product.stock < threshold &&
        (!rule.categoryId || product.categoryId === rule.categoryId) &&
        (!rule.warehouseId || product.warehouseId === rule.warehouseId),
    );
    for (const product of matching) {
      alerts.push({
        ruleId: rule.id,
        ruleName: rule.name,
        productId: product.id,
        productCode: product.code,
        productName: product.name,
        stock: product.stock,
        thresholdQty: threshold,
      });
    }
  }

  return alerts;
}
