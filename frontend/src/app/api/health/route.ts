import { NextResponse } from "next/server";
import { sql } from "drizzle-orm";

// Neon có thể mất vài giây để thức sau thời gian không hoạt động.
const TIMEOUT_MS = 10_000;

async function probe() {
  const { db } = await import("@/server/db/client");
  await db.execute(sql`SELECT 1`);
}

export async function GET() {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      probe(),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error("timeout")), TIMEOUT_MS);
      }),
    ]);
    return NextResponse.json({ status: "ok" });
  } catch {
    return NextResponse.json({ status: "unavailable" }, { status: 503 });
  } finally {
    clearTimeout(timer);
  }
}
