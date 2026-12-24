import { createHash } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import type { db } from "@/server/db/client";
import type { inventoryTransactions, invoicePayments, salesInvoices } from "@/server/db/schema";

// UUID v8 riêng cho mỗi tài khoản và thao tác. Client không chọn được ID chứng từ trực tiếp.
export function writeId(key: string | null, userId: string, scope: string) {
  if (key === null) return undefined;
  if (!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(key)) return null;
  const bytes = createHash("sha256")
    .update(JSON.stringify([userId, scope, key.toLowerCase()]))
    .digest();
  bytes[6] = (bytes[6] & 15) | 128;
  bytes[8] = (bytes[8] & 63) | 128;
  const h = bytes.subarray(0, 16).toString("hex");
  return [h.slice(0, 8), h.slice(8, 12), h.slice(12, 16), h.slice(16, 20), h.slice(20)].join("-");
}

export class AlreadyRecorded extends Error {
  constructor(readonly recordId: string) {
    super("Thao tác này đã được ghi. Kiểm tra lịch sử trước khi lập chứng từ mới.");
  }
}

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
type Ledger = typeof inventoryTransactions | typeof salesInvoices | typeof invoicePayments;

// Chờ lần ghi trước kết thúc rồi đọc lại theo UUID đầy đủ. Rollback không giữ chỗ.
export async function checkWrite(tx: Tx, table: Ledger, id: string) {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${id}::text, 0))`);
  const [existing] = await tx.select({ id: table.id }).from(table).where(eq(table.id, id));
  if (existing) throw new AlreadyRecorded(id);
}
