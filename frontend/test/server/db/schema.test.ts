import { describe, expect, it } from "vitest";

import { client, db, resetDb } from "@test/db";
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

it("migration 0018 đổi đủ 11 cột tiền và giữ kiểu công nợ đầu kỳ (#78)", async () => {
  const { rows } = await client.query<{ field: string; type: string }>(`
    select table_name || '.' || column_name as field, data_type as type
    from information_schema.columns where table_schema = 'public'
  `);
  const types = Object.fromEntries(rows.map(({ field, type }) => [field, type]));
  expect(types).toMatchObject({
    "products.price": "bigint",
    "products.cost": "bigint",
    "inventory_transactions.unit_cost": "bigint",
    "sales_invoices.total": "bigint",
    "sales_invoice_items.unit_price": "bigint",
    "sales_invoice_items.unit_cost": "bigint",
    "sales_invoice_items.line_total": "bigint",
    "invoice_payments.amount": "bigint",
    "product_prices.price": "bigint",
    "product_price_history.old_price": "bigint",
    "product_price_history.new_price": "bigint",
    "customers.opening_debt": "numeric",
    "suppliers.opening_debt": "numeric",
  });
});
