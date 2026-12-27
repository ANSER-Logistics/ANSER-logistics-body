import { normalizeIdentifier } from "@/lib/normalizeIdentifier";
import { asc, eq } from "drizzle-orm";
import { db } from "@/server/db/client";
import { warehouses } from "@/server/db/schema";

export type Warehouse = typeof warehouses.$inferSelect;

export async function listWarehouses(reader: Pick<typeof db, "select"> = db) {
  return reader.select().from(warehouses).orderBy(asc(warehouses.name));
}

export class WarehouseNameTakenError extends Error {
  constructor() {
    super("Tên kho đã tồn tại.");
  }
}

export async function createWarehouse(rawName: string) {
  const name = normalizeIdentifier(rawName);
  if (!name) throw new Error("Thiếu tên kho.");
  // Kho cũ có thể lưu dấu tổ hợp. Với hai lần tạo đồng thời, UNIQUE
  // trên tên đã chuẩn hoá phân xử ngay cả khi cả hai cùng đọc thấy trống.
  const rows = await db.select({ name: warehouses.name }).from(warehouses);
  if (rows.some((row) => normalizeIdentifier(row.name) === name)) throw new WarehouseNameTakenError();
  const [warehouse] = await db
    .insert(warehouses)
    .values({ name })
    .onConflictDoNothing({ target: warehouses.name })
    .returning();
  if (!warehouse) throw new WarehouseNameTakenError();
  return warehouse;
}

export async function updateWarehouse(id: string, patch: Partial<{ notificationEmail: string | null }>) {
  // Drizzle ném "No values to set" với .set({}) — patch rỗng thì trả bản ghi hiện tại thay vì 500.
  if (Object.values(patch).every((v) => v === undefined)) {
    const [current] = await db.select().from(warehouses).where(eq(warehouses.id, id));
    return current;
  }
  const [warehouse] = await db.update(warehouses).set(patch).where(eq(warehouses.id, id)).returning();
  return warehouse;
}
