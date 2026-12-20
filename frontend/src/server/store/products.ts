import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { khopTuKhoa } from "@/lib/timKiem";
import { db } from "@/server/db/client";
import { categories, inventoryTransactions, products, salesInvoiceItems } from "@/server/db/schema";
import { getOrCreateCategoryByName } from "@/server/store/categories";

export type Product = typeof products.$inferSelect & {
  category?: string;
};

export const PRODUCT_CATEGORIES = ["Nguyên vật liệu", "Bán thành phẩm", "Thành phẩm", "Phụ liệu"] as const;

export const LOW_STOCK_THRESHOLD = 20;

export function productStatus(stock: number, threshold = LOW_STOCK_THRESHOLD) {
  if (stock <= 0) return "Hết hàng" as const;
  if (stock < threshold) return "Sắp hết" as const;
  return "Còn hàng" as const;
}

export async function listProducts(filter?: {
  search?: string;
  categoryId?: string;
  category?: string;
  warehouseIds?: string[];
}): Promise<Product[]> {
  const conditions = [];
  if (filter?.categoryId) {
    conditions.push(eq(products.categoryId, filter.categoryId));
  } else if (filter?.category) {
    conditions.push(eq(categories.name, filter.category));
  }
  if (filter?.warehouseIds) {
    conditions.push(inArray(products.warehouseId, filter.warehouseIds));
  }

  const rows = await db
    .select({
      id: products.id,
      code: products.code,
      name: products.name,
      categoryId: products.categoryId,
      warehouseId: products.warehouseId,
      linkedProductId: products.linkedProductId,
      unit: products.unit,
      baseUnit: products.baseUnit,
      unitFactor: products.unitFactor,
      stock: products.stock,
      price: products.price,
      cost: products.cost,
      isReducedVat: products.isReducedVat,
      createdAt: products.createdAt,
      updatedAt: products.updatedAt,
      category: categories.name,
    })
    .from(products)
    .leftJoin(categories, eq(products.categoryId, categories.id))
    .where(conditions.length ? and(...conditions) : undefined)
    .orderBy(asc(products.code));

  const tuKhoa = filter?.search ?? "";
  return rows
    .filter((r) => khopTuKhoa(tuKhoa, r.code, r.name))
    .map((r) => ({
      ...r,
      category: r.category ?? "Chưa phân loại",
    }));
}

export async function getProductById(id: string): Promise<Product | undefined> {
  const rows = await db
    .select({
      id: products.id,
      code: products.code,
      name: products.name,
      categoryId: products.categoryId,
      warehouseId: products.warehouseId,
      linkedProductId: products.linkedProductId,
      unit: products.unit,
      baseUnit: products.baseUnit,
      unitFactor: products.unitFactor,
      stock: products.stock,
      price: products.price,
      cost: products.cost,
      isReducedVat: products.isReducedVat,
      createdAt: products.createdAt,
      updatedAt: products.updatedAt,
      category: categories.name,
    })
    .from(products)
    .leftJoin(categories, eq(products.categoryId, categories.id))
    .where(eq(products.id, id))
    .limit(1);

  if (!rows[0]) return undefined;
  return {
    ...rows[0],
    category: rows[0].category ?? "Chưa phân loại",
  };
}

// Mã mới = số lớn nhất đang có trong các mã dạng SP-<số>, cộng 1. Đếm số dòng thì trùng mã
// sau khi xoá sản phẩm; và Postgres trả `count`, `max` kiểu số lớn dưới dạng CHUỖI, nên phải
// `Number()` trước khi cộng (`"6" + 1` ra "61").
async function generateProductCode() {
  const rows = await db
    .select({ max: sql<string | null>`max(substring(${products.code} from '^SP-([0-9]{1,15})$')::bigint)` })
    .from(products);
  const next = Number(rows[0]?.max ?? 0) + 1;
  return `SP-${String(next).padStart(3, "0")}`;
}

export async function createProduct(input: {
  name: string;
  categoryId?: string | null;
  category?: string;
  unit: string;
  stock: number;
  price: number;
  /** Giá vốn đơn vị. Bỏ qua = CHƯA BIẾT (`null`), khác hẳn 0. */
  cost?: number | null;
  warehouseId: string;
  employeeId?: string;
}) {
  let resolvedCategoryId = input.categoryId ?? null;
  if (!resolvedCategoryId && input.category) {
    const cat = await getOrCreateCategoryByName(input.category);
    resolvedCategoryId = cat.id;
  }

  const code = await generateProductCode();
  return db.transaction(async (tx) => {
    const [product] = await tx
      .insert(products)
      .values({
        code,
        name: input.name,
        categoryId: resolvedCategoryId,
        unit: input.unit,
        stock: input.stock,
        price: input.price,
        cost: input.cost ?? null,
        warehouseId: input.warehouseId,
      })
      .returning();
    // Dùng số lượng DB đã lưu để sổ khớp cả khi numeric(14,3) làm tròn.
    if (product.stock > 0) {
      await tx.insert(inventoryTransactions).values({
        productId: product.id,
        warehouseId: product.warehouseId,
        type: "adjustment",
        quantity: product.stock,
        unitCost: product.cost,
        employeeId: input.employeeId,
        note: "Tồn đầu khi tạo sản phẩm",
      });
    }
    return product;
  });
}

export class ProductUnitChangeError extends Error {}

export const unitChangeMessage = "Không thể đổi đơn vị tính khi sản phẩm còn tồn hoặc đã có chứng từ.";

export async function unitChangeBlocked(reader: Pick<typeof db, "select">, id: string, stock: number) {
  if (stock !== 0) return true;
  const [ledger] = await reader
    .select({ id: inventoryTransactions.id })
    .from(inventoryTransactions)
    .where(eq(inventoryTransactions.productId, id))
    .limit(1);
  if (ledger) return true;
  const [sale] = await reader
    .select({ id: salesInvoiceItems.id })
    .from(salesInvoiceItems)
    .where(eq(salesInvoiceItems.productId, id))
    .limit(1);
  return Boolean(sale);
}

export async function updateProduct(
  id: string,
  patch: Partial<{
    name: string;
    categoryId: string | null;
    category: string;
    unit: string;
    stock: number;
    price: number;
    cost: number | null;
    warehouseId: string;
  }>,
) {
  const updateData: Record<string, unknown> = { ...patch, updatedAt: new Date() };

  if (patch.category !== undefined && patch.categoryId === undefined) {
    if (patch.category) {
      const cat = await getOrCreateCategoryByName(patch.category);
      updateData.categoryId = cat.id;
    } else {
      updateData.categoryId = null;
    }
  }
  delete updateData.category;

  return db.transaction(async (tx) => {
    const [current] = await tx.select().from(products).where(eq(products.id, id)).for("update");
    if (!current) return undefined;
    if (patch.unit !== undefined && patch.unit !== current.unit && (await unitChangeBlocked(tx, id, current.stock))) {
      throw new ProductUnitChangeError(unitChangeMessage);
    }
    const [updated] = await tx.update(products).set(updateData).where(eq(products.id, id)).returning();
    return updated;
  });
}

export async function deleteProduct(id: string) {
  await db.delete(products).where(eq(products.id, id));
}
