import { profileExpected } from "@/server/profileExpected";
import { desc, eq, sql, and, type SQL } from "drizzle-orm";
import { db } from "@/server/db/client";
import { companySettings } from "@/server/db/schema";

export async function ensureCompanySettingsRow(writer: Pick<typeof db, "transaction"> = db) {
  return writer.transaction(async (tx) => {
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
  guard?: SQL,
) {
  const current = await ensureCompanySettingsRow();
  if (Object.values(patch).every((value) => value === undefined)) return current;
  const rows = await db
    .update(companySettings)
    .set({ ...patch, updatedAt: new Date() })
    .where(and(eq(companySettings.id, current.id), guard))
    .returning();
  return rows[0];
}

export function companyGuard(patch: Parameters<typeof updateCompanySettings>[0], expected: unknown) {
  return profileExpected(patch, expected, companySettings);
}
