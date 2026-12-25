import { asc, eq, sql } from "drizzle-orm";
import { db } from "@/server/db/client";
import { categories } from "@/server/db/schema";

export type Category = typeof categories.$inferSelect;

export const DEFAULT_CATEGORIES = ["Nguyên vật liệu", "Bán thành phẩm", "Thành phẩm", "Phụ liệu"] as const;

export async function listCategories(reader: Pick<typeof db, "select"> = db): Promise<Category[]> {
  return reader.select().from(categories).orderBy(asc(categories.name));
}

export async function getCategoryById(id: string): Promise<Category | undefined> {
  const rows = await db.select().from(categories).where(eq(categories.id, id)).limit(1);
  return rows[0];
}

// Previously, the same word "Dầu nhớt" and "dầu nhớt" are considered different string to `eq()`
// Adding additional normalization steps:
// First, every character is normalized to Unicode (NFC), ensuring words typed using different OS/typing method will not only look the same, but also has the same bytes
// Then, the name is trimmed, double or more spaced will be replaced with single space
function normalizeCategoryName(name: string): string {
  return name.normalize("NFC").trim().replace(/\s+/g, " ");
}

export class EmptyCategoryNameError extends Error {
  constructor() {
    super("Tên danh mục không được để trống.");
  }
}

export async function getOrCreateCategoryByName(
  name: string,
  runner: Pick<typeof db, "select" | "insert"> = db,
): Promise<Category> {
  const normalized = normalizeCategoryName(name);
  // "   " chuẩn hoá thành "" — không chặn ở đây thì thành một danh mục không tên.
  if (!normalized) throw new EmptyCategoryNameError();

  const find = async () =>
    (
      await runner
        .select()
        .from(categories)
        .where(sql`lower(${categories.name}) = lower(${normalized})`)
        .limit(1)
    )[0];
  const existing = await find();
  if (existing) return existing;

  // ON CONFLICT giữ transaction dùng được nếu request khác vừa tạo cùng tên.
  try {
    const [inserted] = await runner.insert(categories).values({ name: normalized }).onConflictDoNothing().returning();
    if (inserted) return inserted;
  } catch (error) {
    // Giữ thông báo của store và giữ cause để route nhận biết lỗi transaction.
    throw new Error("Không thể tạo hoặc tìm danh mục: " + normalized, { cause: error });
  }
  const retry = await find();
  if (retry) return retry;
  throw new Error(`Không thể tạo hoặc tìm danh mục: ${normalized}`);
}

export async function seedCategories(writer: Pick<typeof db, "select" | "insert"> = db): Promise<Category[]> {
  const existing = await listCategories(writer);
  if (existing.length > 0) return existing;

  const inserted = await writer
    .insert(categories)
    .values(DEFAULT_CATEGORIES.map((name) => ({ name })))
    .returning();
  return inserted;
}
