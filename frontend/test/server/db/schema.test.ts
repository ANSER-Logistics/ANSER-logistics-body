import { eq } from "drizzle-orm";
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

describe("migration 0019 — sửa theo review #67", () => {
  const MAX = Number.MAX_SAFE_INTEGER;

  async function giaMau() {
    await resetDb();
    const [kho] = await db.insert(warehouses).values({ name: "Kho A" }).returning();
    const [sp] = await db.insert(products).values({ code: "DN-01", name: "Dầu", warehouseId: kho.id }).returning();
    const [tier] = await db.insert(priceTiers).values({ code: "retail", name: "Bán lẻ" }).returning();
    return { productId: sp.id, tierId: tier.id };
  }

  it("mọi cột tiền bigint có CHECK giữ giá trị trong số nguyên an toàn của JS", async () => {
    const { rows } = await client.query<{ col: string; def: string }>(`
      select conrelid::regclass || '.' || conname as col, pg_get_constraintdef(oid) as def
      from pg_constraint where contype = 'c' and conname like '%\\_an\\_toan\\_js'
    `);
    expect(rows.map((r) => r.col).sort()).toEqual(
      [
        "inventory_transactions.inv_tx_unit_cost_an_toan_js",
        "invoice_payments.payment_amount_an_toan_js",
        "product_price_history.price_history_new_price_an_toan_js",
        "product_price_history.price_history_old_price_an_toan_js",
        "product_prices.product_prices_price_an_toan_js",
        "products.products_cost_an_toan_js",
        "products.products_price_an_toan_js",
        "sales_invoice_items.invoice_item_line_total_an_toan_js",
        "sales_invoice_items.invoice_item_unit_cost_an_toan_js",
        "sales_invoice_items.invoice_item_unit_price_an_toan_js",
        "sales_invoices.sales_invoices_total_an_toan_js",
      ].sort(),
    );
    for (const { def } of rows) expect(def).toContain(String(MAX));
  });

  it("lưu và đọc lại đúng Number.MAX_SAFE_INTEGER, chặn số vượt quá (thay vì lưu sai im lặng)", async () => {
    const gia = await giaMau();
    const [row] = await db
      .insert(productPrices)
      .values({ ...gia, price: MAX })
      .returning();
    expect(row.price).toBe(MAX);

    await db.delete(productPrices);
    await expect(db.insert(productPrices).values({ ...gia, price: MAX + 1 })).rejects.toMatchObject({
      cause: { constraint: "product_prices_price_an_toan_js" },
    });
    await expect(
      db
        .update(products)
        .set({ cost: -(MAX + 1) })
        .where(eq(products.id, gia.productId)),
    ).rejects.toMatchObject({ cause: { constraint: "products_cost_an_toan_js" } });
  });

  it("product_prices.updated_at tự cập nhật khi sửa giá, cả update lẫn upsert", async () => {
    const gia = await giaMau();
    const cu = new Date("2020-01-01T00:00:00Z");
    await db.insert(productPrices).values({ ...gia, price: 50_000, updatedAt: cu });

    const [sua] = await db.update(productPrices).set({ price: 55_000 }).returning();
    expect(sua.updatedAt.getTime()).toBeGreaterThan(cu.getTime());

    await db.update(productPrices).set({ updatedAt: cu });
    const [upsert] = await db
      .insert(productPrices)
      .values({ ...gia, price: 60_000 })
      .onConflictDoUpdate({ target: [productPrices.productId, productPrices.tierId], set: { price: 60_000 } })
      .returning();
    expect(upsert.updatedAt.getTime()).toBeGreaterThan(cu.getTime());
  });

  it("có index cho lịch sử giá theo sản phẩm × mức × thời gian, và cho product_prices.tier_id", async () => {
    const { rows } = await client.query<{ indexname: string; indexdef: string }>(`
      select indexname, indexdef from pg_indexes
      where tablename in ('product_prices', 'product_price_history')
    `);
    const defs = Object.fromEntries(rows.map((r) => [r.indexname, r.indexdef]));
    expect(defs["product_price_history_product_tier_changed_idx"]).toContain("(product_id, tier_id, changed_at)");
    expect(defs["product_prices_tier_idx"]).toContain("(tier_id)");
  });
});
