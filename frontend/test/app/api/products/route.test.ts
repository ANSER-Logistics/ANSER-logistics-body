import { beforeEach, expect, it, vi } from "vitest";
vi.mock("@/server/db/client", () => import("@test/db"));
vi.mock("@/server/session", () => ({
  requireAdminUser: async () => ({ user: { role: "admin" } }),
  requireSessionUser: async () => ({ user: { role: "admin" } }),
}));
import { db, resetDb } from "@test/db";
import { products, warehouses, inventoryTransactions } from "@/server/db/schema";
import { POST } from "@/app/api/products/route";

beforeEach(resetDb);
const request = (body: unknown) => new Request("http://localhost", { method: "POST", body: JSON.stringify(body) });
async function example() {
  const [w] = await db.insert(warehouses).values({ name: "Kho A" }).returning();
  return { warehouseId: w.id, name: "Dầu", unit: "L", category: "Dầu", price: 30000 };
}

it("từ chối tồn đầu không hợp lệ", async () => {
  const data = await example();
  for (const stock of [0.0004, 1.0005, 1e11, -1, null, true, "", "1e3", "5.", "1.00050", "99999999999.9991"]) {
    const res = await POST(request({ ...data, stock }));
    expect(res.status).toBe(400);
  }
  expect(await db.select().from(products)).toHaveLength(0);
  expect(await db.select().from(inventoryTransactions)).toHaveLength(0);
});
it.each([0, 0.5, 2.755, ".5", "2.7550", "1.0000", "99999999999.999", "99999999999.9990"])(
  "lưu đúng tồn đầu %s",
  async (stock) => {
    const res = await POST(request({ ...(await example()), stock }));
    expect(res.status).toBe(201);
    expect((await db.select().from(products))[0].stock).toBe(Number(stock));
  },
);
