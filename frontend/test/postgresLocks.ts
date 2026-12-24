import { createRequire } from "node:module";
import { randomUUID } from "node:crypto";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { sql } from "drizzle-orm";
import { afterAll } from "vitest";
import * as schema from "@/server/db/schema";

// Chỉ chạy trên database thử riêng ở localhost. Không dùng DATABASE_URL của ứng dụng.
const database = process.env.BODY_PG_TEST_DB;
if (!database || !/^body_test_[a-z0-9_]+$/.test(database)) throw new Error("Cần database body_test_*");
const { Pool } = createRequire(import.meta.url)("pg");
const tag = "body-" + randomUUID();
const pool = new Pool({
  host: "127.0.0.1",
  port: Number(process.env.PGPORT || 5432),
  database,
  application_name: tag,
  statement_timeout: 10000,
});
export const db = drizzle(pool, { schema });
afterAll(async () => {
  await pool.end();
});
// Các file test có thể khởi tạo cùng database trống ở hai worker.
const migrator = await pool.connect();
try {
  await migrator.query("select pg_advisory_lock(242205)");
  await migrate(drizzle(migrator), { migrationsFolder: "src/server/db/migrations" });
} finally {
  // Đóng riêng kết nối migration để PostgreSQL nhả khoá kể cả khi migration lỗi.
  migrator.release(true);
}

// Giữ một dòng cho đến khi cả hai request đã thực sự chờ khoá trên hai kết nối.
export async function contend(id: string, first: () => Promise<Response>, second: () => Promise<Response>) {
  async function waiting(n: number) {
    const end = Date.now() + 5000;
    while (Date.now() < end) {
      const { rows } = await pool.query(
        "select count(*)::int n from pg_stat_activity where application_name=$1 and wait_event_type='Lock' and query ilike '%for update%'",
        [tag],
      );
      if (rows[0].n === n) return;
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    throw new Error("Không thấy đủ kết nối chờ khoá: " + n);
  }
  const pending: Promise<Response>[] = [];
  try {
    await db.transaction(async (tx) => {
      await tx.execute(sql`select id from products where id=${id} for update`);
      pending.push(first());
      await waiting(1);
      pending.push(second());
      await waiting(2);
    });
    return await Promise.all(pending);
  } finally {
    await Promise.allSettled(pending);
  }
}
