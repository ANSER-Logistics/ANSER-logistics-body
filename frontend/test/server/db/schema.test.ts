import { describe, expect, it } from "vitest";

import { db, resetDb } from "@test/db";
import { priceTiers, productPriceHistory, productPrices, products, warehouses } from "@/server/db/schema";

// Ràng buộc của #65 phải có thật trong migration, không chỉ trong schema.ts
// (drizzle-kit từng bỏ sót CHECK khi generate).
describe("price tiers (#65)", () => {
  // Chạy TRƯỚC resetDb: resetDb truncate mọi bảng, kể cả dữ liệu seed.
  it("migration seed đúng 3 mức đã xác nhận", async () => {
    const rows = await db.select().from(priceTiers).orderBy(priceTiers.sortOrder);
    expect(rows.map((r) => [r.code, r.name])).toEqual([
      ["retail", "Bán lẻ"],
      ["agent_1", "Đại lý cấp 1"],
      ["agent_2", "Đại lý cấp 2"],
    ]);
  });

  it("chặn giá 0, trùng sản phẩm × mức, và dòng lịch sử không đổi gì", async () => {
    await resetDb();
    const [kho] = await db.insert(warehouses).values({ name: "Kho A" }).returning();
    const [sp] = await db.insert(products).values({ code: "DN-01", name: "Dầu", warehouseId: kho.id }).returning();
    const [tier] = await db.insert(priceTiers).values({ code: "retail", name: "Bán lẻ" }).returning();
    const gia = { productId: sp.id, tierId: tier.id };

    await expect(db.insert(productPrices).values({ ...gia, price: 0 })).rejects.toThrow();
    await db.insert(productPrices).values({ ...gia, price: 50_000 });
    await expect(db.insert(productPrices).values({ ...gia, price: 60_000 })).rejects.toThrow();

    await expect(
      db.insert(productPriceHistory).values({ ...gia, oldPrice: 50_000, newPrice: 50_000 }),
    ).rejects.toThrow();
    await expect(db.insert(productPriceHistory).values({ ...gia, oldPrice: null, newPrice: 0 })).rejects.toThrow();
    await db.insert(productPriceHistory).values({ ...gia, oldPrice: null, newPrice: 50_000 });

    await expect(db.insert(priceTiers).values({ code: "RETAIL", name: "trùng" })).rejects.toThrow();
  });
});
