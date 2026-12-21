import { beforeEach, expect, it, vi } from "vitest";
vi.mock("@/server/db/client", () => import("@test/db"));
vi.mock("@/server/session", () => ({ requireAdminUser: async () => ({ user: { role: "admin" } }) }));
import { db, resetDb } from "@test/db";
import { products, warehouses } from "@/server/db/schema";
import { POST } from "@/app/api/ai/inventory-cost/route";

beforeEach(async () => {
  await resetDb();
  const [w] = await db.insert(warehouses).values({ name: "Kho" }).returning();
  await db.insert(products).values(["A", "B"].map((code) => ({ code, name: code, warehouseId: w.id })));
});
const post = (code: string, unit_cost: number, options: Record<string, unknown> = {}) =>
  POST(
    new Request("http://localhost/api/ai/inventory-cost", {
      method: "POST",
      body: JSON.stringify({ unit_costs: [{ code, unit_cost }], ...options }),
    }),
  );

it("chỉ ghi đúng giá vốn và sản phẩm đã xem trước", async () => {
  const { previewId } = await (await post("A", 5000)).json();
  expect(previewId).toBeTruthy();
  const confirm = { previewId, dryRun: false };
  expect((await post("B", 9000, confirm)).status).toBe(409);
  expect((await post("A", 9000, confirm)).status).toBe(409);
  expect((await post("B", 9000, { dryRun: false })).status).toBe(409);
  expect((await db.select().from(products)).every((p) => p.cost === null)).toBe(true);
  expect((await post("A", 5000, confirm)).status).toBe(200);
  expect((await db.select().from(products).orderBy(products.code)).map((p) => p.cost)).toEqual([5000, null]);
  expect((await post("A", 5000, confirm)).status).toBe(409);
});
it("giữ giá mới phát sinh kể cả khi chọn ghi đè", async () => {
  const { previewId } = await (await post("A", 5000)).json();
  await db.update(products).set({ cost: 7000 });
  expect((await post("A", 5000, { previewId, dryRun: false, overwrite: true })).status).toBe(409);
  expect((await db.select().from(products)).every((p) => p.cost === 7000)).toBe(true);
});
