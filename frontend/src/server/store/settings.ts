import { desc, eq, sql } from "drizzle-orm";
import { db } from "@/server/db/client";
import { companySettings } from "@/server/db/schema";

export async function ensureCompanySettingsRow() {
  return db.transaction(async (tx) => {
    // Khoá cả lúc bảng trống: khoá dòng không giúp khi chưa có dòng nào.
    await tx.execute(sql`LOCK TABLE company_settings IN SHARE ROW EXCLUSIVE MODE`);
    const [current] = await tx
      .select()
      .from(companySettings)
      .orderBy(desc(companySettings.updatedAt), companySettings.id)
      .limit(1);
    if (current) {
      // Toàn bộ hoá đơn hiện ghi đơn vị đồng. Sửa lựa chọn tiền tệ cũ chưa được hỗ trợ.
      if (current.currency !== "VND") {
        const [updated] = await tx
          .update(companySettings)
          .set({ currency: "VND" })
          .where(eq(companySettings.id, current.id))
          .returning();
        return updated;
      }
      return current;
    }
    const [created] = await tx.insert(companySettings).values({ name: "ANSER" }).returning();
    return created;
  });
}

export async function getCompanySettings() {
  return ensureCompanySettingsRow();
}

export async function updateCompanySettings(
  patch: Partial<{
    name: string;
    address: string | null;
    phone: string | null;
    email: string | null;
    taxCode: string | null;
    currency: "VND";
  }>,
) {
  const current = await ensureCompanySettingsRow();
  const rows = await db
    .update(companySettings)
    .set({ ...patch, updatedAt: new Date() })
    .where(eq(companySettings.id, current.id))
    .returning();
  return rows[0];
}
