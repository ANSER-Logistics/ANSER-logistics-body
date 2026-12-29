import { beforeEach, afterEach, it, expect, vi } from "vitest";
import { db, resetDb } from "@test/db";
import { products, customers, warehouses } from "@/server/db/schema";
import { POST } from "@/app/api/ai/document/route";
vi.mock("@/server/db/client", () => import("@test/db"));
vi.mock("@/server/session", () => ({ getSessionUser: async () => ({ role: "admin" }) }));
beforeEach(async () => {
  await resetDb();
  vi.stubEnv("BRAIN_URL", "http://brain.test");
  vi.stubEnv("BRAIN_API_TOKEN", "test");
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => Response.json({ ok: true })),
  );
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});
async function setup() {
  const [w] = await db.insert(warehouses).values({ name: "A" }).returning();
  const [p] = await db
    .insert(products)
    .values({ warehouseId: w.id, name: "Dầu", unit: "L", code: "X", price: 10000, stock: 10 })
    .returning();
  const [c] = await db.insert(customers).values({ name: "Lan" }).returning();
  return (price?: unknown) =>
    POST(
      new Request("http://localhost", {
        method: "POST",
        body: JSON.stringify({
          mau: "bao_gia",
          customerId: c.id,
          customerName: "Tên dự phòng",
          items: [{ productId: p.id, quantity: 1, expectedUnitPrice: price }],
        }),
      }),
    );
}
it("giá đã đổi thì không gọi Brain đến khi người lập xác nhận giá mới", async () => {
  const send = await setup();
  await db.update(products).set({ price: 15000 });
  expect((await send(10000)).status).toBe(409);
  expect(fetch).not.toHaveBeenCalled();
  expect((await send(15000)).status).toBe(200);
  expect(JSON.parse(String(vi.mocked(fetch).mock.calls[0][1]?.body)).dong[0].thanh_tien).toBe(15000);
});
it("khách đã xoá không được chuyển thành khách vãng lai", async () => {
  const send = await setup();
  await db.delete(customers);
  expect((await send(10000)).status).toBe(409);
  expect(fetch).not.toHaveBeenCalled();
});
it("từ chối thiếu giá hoặc sai kiểu", async () => {
  const send = await setup();
  for (const price of [undefined, null, "10000", -1]) expect((await send(price)).status).toBe(400);
  expect(fetch).not.toHaveBeenCalled();
});
