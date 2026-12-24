import { it, expect, vi } from "vitest";
vi.mock("@/server/db/client", () => import("@test/postgresLocks"));
vi.mock("@/server/session", () => ({
  requireAdminUser: async () => ({ user: { role: "admin" } }),
  requireSessionUser: async () => ({ user: { role: "admin" } }),
}));
it.skipIf(!process.env.BODY_PG_TEST_DB).each([true, false])(
  "chuyển kho lấy khoá trước phiếu nhập: %s",
  async (moveFirst) => {
    const { db, contend } = await import("@test/postgresLocks");
    const { warehouses, products, inventoryTransactions } = await import("@/server/db/schema");
    const { eq } = await import("drizzle-orm");
    const { PATCH } = await import("@/app/api/products/[id]/route");
    const { POST } = await import("@/app/api/inventory/transactions/route");
    const [a, b] = await db
      .insert(warehouses)
      .values([{ name: crypto.randomUUID() }, { name: crypto.randomUUID() }])
      .returning();
    const [p] = await db
      .insert(products)
      .values({ name: "Dầu", code: crypto.randomUUID(), warehouseId: a.id, stock: 0, price: 20000, unit: "L" })
      .returning();
    const move = () =>
      PATCH(new Request("http://localhost", { method: "PATCH", body: JSON.stringify({ warehouseId: b.id }) }), {
        params: Promise.resolve({ id: p.id }),
      });
    const receipt = () =>
      POST(
        new Request("http://localhost", {
          method: "POST",
          body: JSON.stringify({
            productId: p.id,
            expectedWarehouseId: a.id,
            type: "import",
            quantity: 5,
            unitCost: 12000,
          }),
        }),
      );
    const responses = await contend(p.id, moveFirst ? move : receipt, moveFirst ? receipt : move);
    expect(responses.map((r) => r.status)).toEqual([moveFirst ? 200 : 201, 409]);
    const [actual] = await db.select().from(products).where(eq(products.id, p.id));
    expect(actual).toMatchObject({
      warehouseId: moveFirst ? b.id : a.id,
      stock: moveFirst ? 0 : 5,
      cost: moveFirst ? null : 12000,
    });
    const ledger = await db.select().from(inventoryTransactions).where(eq(inventoryTransactions.productId, p.id));
    expect(ledger.map((row) => row.quantity)).toEqual(moveFirst ? [] : [5]);
  },
);
