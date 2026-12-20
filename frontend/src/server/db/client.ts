import net from "node:net";
import { Pool } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-serverless";
import * as schema from "./schema";

if (!process.env.DATABASE_URL) {
  throw new Error("DATABASE_URL is not set. Add it to frontend/.env.local.");
}

// Node 20+ Happy Eyeballs defaults to 250ms per address family, which is too tight
// for Vietnam -> Neon (us-east-2) RTT (~245-280ms) and causes intermittent failures.
net.setDefaultAutoSelectFamilyAttemptTimeout(1000);

// Pool-based (WebSocket) driver — needed for real db.transaction() support,
// unlike the lighter neon-http driver which can only run single statements.
export const db = drizzle(new Pool({ connectionString: process.env.DATABASE_URL }), { schema });
