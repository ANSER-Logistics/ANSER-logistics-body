import { it, expect, vi } from "vitest";
vi.mock("@/server/db/client", () => import("@test/db"));
import { db, resetDb } from "@test/db";
import { warehouses, categories, inventoryTransactions } from "@/server/db/schema";
import { createProduct } from "@/server/store/products";
import { layBayNgay } from "@/server/tongQuan";
import { getReportSummary } from "@/server/reports";
import { sumStockQuantity } from "@/lib/stockQuantity";

it("làm tròn từng phiếu trước khi cộng tiền nhập", async () => {
  const now = new Date("2026-05-20T12:00:00Z");
  await resetDb();
  const [w] = await db.insert(warehouses).values({ name: "A" }).returning();
  const [cat] = await db.insert(categories).values({ name: "Dầu" }).returning();
  const product = await createProduct({
    name: "Dầu",
    categoryId: cat.id,
    warehouseId: w.id,
    unit: "L",
    price: 33500,
    stock: 0,
    cost: null,
  });
  const base = { productId: product.id, warehouseId: w.id, createdAt: now };
  const line = { ...base, type: "import", quantity: 1.001, unitCost: 33500 };
  await db.insert(inventoryTransactions).values([line, line]);
  expect((await layBayNgay(now)).at(-1)?.tienNhap).toBe(67068);
});

it("cộng đúng số lượng nhập và xuất trong ngày và cả tuần", async () => {
  await resetDb();
  const [w] = await db.insert(warehouses).values({ name: "A" }).returning();
  const [cat] = await db.insert(categories).values({ name: "Dầu" }).returning();
  const product = await createProduct({
    name: "Dầu",
    categoryId: cat.id,
    warehouseId: w.id,
    unit: "L",
    price: 33500,
    stock: 0,
    cost: null,
  });
  const base = { productId: product.id, warehouseId: w.id };
  const now = new Date("2026-05-20T12:00:00Z");
  vi.useFakeTimers({ toFake: ["Date"] });
  try {
    vi.setSystemTime(now);
    for (const [days, quantity] of [
      [0, 0.1],
      [0, 0.2],
      [1, 0.1],
      [2, 0.2],
    ]) {
      const createdAt = new Date(now.getTime() - days * 86400000);
      await db.insert(inventoryTransactions).values([
        { ...base, createdAt, type: "import", quantity },
        { ...base, createdAt, type: "export", quantity: -quantity },
      ]);
    }
    const { dailyFlow } = await getReportSummary();
    expect(dailyFlow.at(-1)).toMatchObject({ a: 0.3, b: 0.3 });
    for (const key of ["a", "b"] as const) {
      expect(sumStockQuantity(dailyFlow.slice(0, -1).map((d) => d[key]))).toBe(0.3);
      expect(sumStockQuantity(dailyFlow.map((d) => d[key]))).toBe(0.6);
    }
  } finally {
    vi.useRealTimers();
  }
});
