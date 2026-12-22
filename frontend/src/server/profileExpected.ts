import { eq, isNull, and, type SQL } from "drizzle-orm";
import type { PgColumn } from "drizzle-orm/pg-core";

// Chỉ nhận khoá từ patch đã lọc tại route, không lấy tên cột từ expected.
export function profileExpected<T extends object>(patch: T, raw: unknown, columns: Record<keyof T, PgColumn>) {
  const conditions: SQL[] = [];
  for (const key of Object.keys(patch) as (keyof T & string)[]) {
    if (patch[key] === undefined) continue;
    if (!raw || typeof raw !== "object" || Array.isArray(raw) || !Object.hasOwn(raw, key)) return null;
    const value = (raw as Record<string, unknown>)[key];
    const column = columns[key];
    if (value === null && key !== "name" && key !== "currency") conditions.push(isNull(column));
    else if (typeof value !== "string") return null;
    else if (key === "hireDate") {
      const date = new Date(value);
      if (!Number.isFinite(date.getTime())) return null;
      conditions.push(eq(column, date));
    } else {
      if (key === "warehouseId" && !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(value)) return null;
      conditions.push(eq(column, value));
    }
  }
  return and(...conditions);
}
