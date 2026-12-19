import { desc, eq, gte } from "drizzle-orm";
import { db } from "@/server/db/client";
import { operatingExpenses } from "@/server/db/schema";

export type OperatingExpense = typeof operatingExpenses.$inferSelect;
export const EXPENSE_CATEGORIES = ["luong", "thue_kho", "dien_nuoc", "xang_xe", "khac"] as const;
export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number];

export async function listExpenses(filter?: { since?: Date }) {
  return db
    .select()
    .from(operatingExpenses)
    .where(filter?.since ? gte(operatingExpenses.date, filter.since) : undefined)
    .orderBy(desc(operatingExpenses.date));
}

export async function createExpense(input: { date: Date; category: ExpenseCategory; amount: number; note?: string }) {
  const [expense] = await db.insert(operatingExpenses).values(input).returning();
  return expense;
}

export async function deleteExpense(id: string) {
  await db.delete(operatingExpenses).where(eq(operatingExpenses.id, id));
}

/** Tổng chi phí vận hành kể từ `since` — dùng cho lãi ròng ở báo cáo. */
export async function sumExpensesSince(since: Date): Promise<number> {
  const rows = await db
    .select({ amount: operatingExpenses.amount })
    .from(operatingExpenses)
    .where(gte(operatingExpenses.date, since));
  return rows.reduce((sum, r) => sum + r.amount, 0);
}
