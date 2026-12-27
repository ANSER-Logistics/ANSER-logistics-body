import { sumStockQuantity } from "@/lib/stockQuantity";
import { and, desc, eq, gte, inArray, lt, sql } from "drizzle-orm";
import { db } from "@/server/db/client";
import { categories, inventoryTransactions, products, salesInvoiceItems, salesInvoices } from "@/server/db/schema";
import { evaluateAlerts } from "@/server/store/automation";
import { listCategories } from "@/server/store/categories";
import { listProducts } from "@/server/store/products";
import { invoiceIdsInWarehouses, invoiceInWarehouses, listInvoices } from "@/server/store/sales";
import { listWarehouses } from "@/server/store/warehouses";
import { DAY_MS, vnDisplayDate, vnIsoDate, vnStartOfDay, vnStartOfDayMonthsAgo, vnWeekday } from "@/server/vnTime";

const WEEKDAY_LABELS = ["CN", "T2", "T3", "T4", "T5", "T6", "T7"];

// Lọc theo kho LÚC BÁN (`invoiceInWarehouses`). Trước đây lọc qua
// `products.warehouseId` (hiện hành): xoá sản phẩm (productId → null) làm mất luôn
// doanh thu cũ khỏi báo cáo, và chuyển kho sản phẩm kéo theo doanh thu cũ sang kho
// mới — cả hai đều sai vì join vào trạng thái HIỆN TẠI của sản phẩm.

async function computeRevenueMetrics(
  warehouseIds: string[],
  sevenDaysAgo: Date,
  reader: Pick<typeof db, "select"> = db,
) {
  const scopedIds = invoiceIdsInWarehouses(warehouseIds);

  const [{ totalRevenue }] = await reader
    .select({ totalRevenue: sql<number>`coalesce(sum(${salesInvoices.total}), 0)::integer` })
    .from(salesInvoices)
    .where(inArray(salesInvoices.id, scopedIds));

  const recentInvoiceTotals = await reader
    .select({ total: salesInvoices.total, createdAt: salesInvoices.createdAt })
    .from(salesInvoices)
    .where(and(gte(salesInvoices.createdAt, sevenDaysAgo), inArray(salesInvoices.id, scopedIds)));

  const revenue7Days = recentInvoiceTotals.reduce((s, inv) => s + inv.total, 0);

  return { totalRevenue, revenue7Days, invoiceCount7Days: recentInvoiceTotals.length, recentInvoiceTotals };
}

export async function getReportSummary() {
  return db.transaction((reader) => readSummary(reader), {
    isolationLevel: "repeatable read",
    accessMode: "read only",
  });
}

async function readSummary(reader: Pick<typeof db, "select">) {
  // Báo cáo luôn tổng hợp toàn bộ kho — lọc theo kho là tính năng riêng của trang Quản lý kho.
  const allWarehouses = await listWarehouses(reader);
  const warehouseIds = allWarehouses.map((w) => w.id);

  const allProducts = await listProducts({ warehouseIds }, reader);
  const totalProducts = allProducts.length;
  const totalStockValue = allProducts.reduce((sum, p) => sum + p.stock * p.price, 0);

  // Giữ cùng kỳ cho truy vấn và cả hai biểu đồ dù lúc tải đã qua nửa đêm ở Việt Nam.
  const sevenDaysAgo = vnStartOfDay(new Date(Date.now() - 6 * DAY_MS));
  const days = Array.from({ length: 7 }, (_, i) => new Date(sevenDaysAgo.getTime() + i * DAY_MS));

  const recentTx = await reader
    .select({
      type: inventoryTransactions.type,
      quantity: inventoryTransactions.quantity,
      createdAt: inventoryTransactions.createdAt,
    })
    .from(inventoryTransactions)
    .innerJoin(products, eq(inventoryTransactions.productId, products.id))
    .where(and(gte(inventoryTransactions.createdAt, sevenDaysAgo), inArray(products.warehouseId, warehouseIds)));

  const dailyFlow: { label: string; a: number; b: number }[] = [];
  for (const day of days) {
    const nextDay = new Date(day.getTime() + DAY_MS);

    const dayTx = recentTx.filter((t) => t.createdAt >= day && t.createdAt < nextDay);
    dailyFlow.push({
      label: WEEKDAY_LABELS[vnWeekday(day)],
      a: sumStockQuantity(dayTx.filter((t) => t.type === "import").map((t) => t.quantity)),
      b: sumStockQuantity(dayTx.filter((t) => t.type === "export").map((t) => Math.abs(t.quantity))),
    });
  }

  const categoryList = await listCategories(reader);
  // Tên nhóm mặc định cũng có thể là tên một danh mục thật.
  const names = new Set(categoryList.map((cat) => cat.name));
  const fallback = "Không rõ danh mục";
  let unknownLabel = fallback;
  for (let i = 1; names.has(unknownLabel); i++) {
    unknownLabel = i === 1 ? fallback + " (tự động)" : fallback + " (tự động " + i + ")";
  }

  const stockTotals = new Map<string | null, number>();
  for (const product of allProducts) {
    const id = product.categoryId ?? null;
    stockTotals.set(id, (stockTotals.get(id) ?? 0) + product.stock);
  }
  const groups = categoryList.map((cat) => ({ label: cat.name, stock: stockTotals.get(cat.id) ?? 0 }));
  if (stockTotals.has(null)) groups.push({ label: unknownLabel, stock: stockTotals.get(null) ?? 0 });
  const maxCategoryStock = Math.max(1, ...groups.map((group) => group.stock));
  const stockByCategory = groups.map(({ label, stock }) => ({
    label,
    pct: Math.round((stock / maxCategoryStock) * 100),
  }));

  const recentImportsRaw = await reader
    .select({
      counterparty: inventoryTransactions.counterparty,
      quantity: inventoryTransactions.quantity,
      createdAt: inventoryTransactions.createdAt,
      productName: products.name,
    })
    .from(inventoryTransactions)
    .innerJoin(products, eq(inventoryTransactions.productId, products.id))
    .where(and(eq(inventoryTransactions.type, "import"), inArray(products.warehouseId, warehouseIds)))
    .orderBy(desc(inventoryTransactions.createdAt))
    .limit(4);

  const recentImports = recentImportsRaw.map((row) => ({
    supplier: row.counterparty || row.productName,
    quantity: row.quantity,
    date: vnDisplayDate(row.createdAt),
  }));

  const lowStockCount = allProducts.filter((p) => p.stock < 20).length;

  const alerts = await evaluateAlerts(warehouseIds, reader);

  // --- Doanh thu (revenue) ---

  const { totalRevenue, revenue7Days, invoiceCount7Days, recentInvoiceTotals } = await computeRevenueMetrics(
    warehouseIds,
    sevenDaysAgo,
    reader,
  );

  const dailyRevenue: { label: string; a: number }[] = [];
  for (const day of days) {
    const nextDay = new Date(day.getTime() + DAY_MS);

    const dayInvoices = recentInvoiceTotals.filter((inv) => inv.createdAt >= day && inv.createdAt < nextDay);
    dailyRevenue.push({
      label: WEEKDAY_LABELS[vnWeekday(day)],
      a: dayInvoices.reduce((s, inv) => s + inv.total, 0),
    });
  }

  // LEFT JOIN products/categories (không INNER JOIN): một dòng hoá đơn của sản phẩm
  // đã bị xoá (productId → null) vẫn phải được tính vào doanh thu, chỉ là không rõ
  // thuộc danh mục nào — INNER JOIN trước đây loại thẳng dòng đó khỏi mọi tổng hợp.
  // Nhóm "Không rõ danh mục" (category = null) gồm CẢ sản phẩm đã xoá LẪN sản phẩm
  // còn nhưng chưa gán danh mục — khác 0 không có nghĩa là đã có sản phẩm bị xoá.
  const revenueByCategoryRaw = await reader
    .select({
      category: categories.name,
      revenue: sql<number>`coalesce(sum(${salesInvoiceItems.lineTotal}), 0)::integer`,
    })
    .from(salesInvoiceItems)
    .innerJoin(salesInvoices, eq(salesInvoiceItems.invoiceId, salesInvoices.id))
    .leftJoin(products, eq(salesInvoiceItems.productId, products.id))
    .leftJoin(categories, eq(products.categoryId, categories.id))
    .where(invoiceInWarehouses(warehouseIds))
    .groupBy(categories.name);

  const maxCategoryRevenue = Math.max(1, ...revenueByCategoryRaw.map((r) => r.revenue));
  const revenueByCategory = categoryList.map((cat) => {
    const revenue = revenueByCategoryRaw.find((r) => r.category === cat.name)?.revenue ?? 0;
    return { label: cat.name, pct: Math.round((revenue / maxCategoryRevenue) * 100), revenue };
  });
  const uncategorizedRevenue = revenueByCategoryRaw.find((r) => r.category === null)?.revenue ?? 0;
  if (uncategorizedRevenue > 0) {
    revenueByCategory.push({
      label: unknownLabel,
      pct: Math.round((uncategorizedRevenue / maxCategoryRevenue) * 100),
      revenue: uncategorizedRevenue,
    });
  }

  const recentInvoiceRows = await listInvoices({ limit: 5, warehouseIds }, reader);
  const recentInvoices = recentInvoiceRows.map((inv) => ({
    customerName: inv.customerName,
    total: inv.total,
    date: vnDisplayDate(inv.createdAt),
  }));

  // --- So sánh theo kho (hiện khi doanh nghiệp có nhiều hơn 1 kho) ---

  const byWarehouse = await Promise.all(
    warehouseIds.map(async (warehouseId) => {
      const warehouseName = allWarehouses.find((w) => w.id === warehouseId)?.name ?? "?";
      const warehouseProducts = await listProducts({ warehouseIds: [warehouseId] }, reader);
      const metrics = await computeRevenueMetrics([warehouseId], sevenDaysAgo, reader);
      return {
        warehouseId,
        warehouseName,
        totalProducts: warehouseProducts.length,
        totalRevenue: metrics.totalRevenue,
        revenue7Days: metrics.revenue7Days,
      };
    }),
  );

  return {
    totalProducts,
    totalStockValue,
    lowStockCount,
    dailyFlow,
    stockByCategory,
    recentImports,
    products: allProducts,
    alerts,
    totalRevenue,
    revenue7Days,
    invoiceCount7Days,
    dailyRevenue,
    revenueByCategory,
    recentInvoices,
    byWarehouse,
  };
}

export type ReportSummary = Awaited<ReturnType<typeof getReportSummary>>;

export type SalesReportPeriod = "day" | "week" | "month";

// Dùng bởi workflow n8n "Báo cáo doanh số định kỳ" (day/week/month) — gọi qua
// /api/n8n/internal/daily-sales.
export async function getSalesReportForPeriod(period: SalesReportPeriod) {
  const since = new Date();
  let until: Date | undefined;
  let periodLabel: string;

  if (period === "day") {
    since.setTime(vnStartOfDay(since).getTime());
    periodLabel = `Hôm nay (${vnDisplayDate(since)})`;
  } else if (period === "week") {
    since.setTime(since.getTime() - 7 * DAY_MS);
    periodLabel = `7 ngày qua (từ ${vnDisplayDate(since)})`;
  } else {
    until = new Date(vnIsoDate(since).slice(0, 7) + "-01T00:00:00+07:00");
    since.setTime(vnStartOfDayMonthsAgo(until, 1).getTime());
    const [year, month] = vnIsoDate(since).split("-");
    periodLabel = `Tháng ${month}/${year}`;
  }

  const periodInvoices = db
    .select({ id: salesInvoices.id, total: salesInvoices.total })
    .from(salesInvoices)
    .where(and(gte(salesInvoices.createdAt, since), until ? lt(salesInvoices.createdAt, until) : undefined));

  const scoped = periodInvoices.as("period_invoices");
  const [{ totalOrders, totalRevenue }] = await db
    .select({
      totalOrders: sql`count(*)`.mapWith(Number),
      totalRevenue: sql`coalesce(sum(${scoped.total}),0)`.mapWith(Number),
    })
    .from(scoped);

  // Dùng thông tin lúc bán, kể cả khi sản phẩm đã bị xoá.
  const items = salesInvoiceItems;
  const revenue = sql`sum(${items.lineTotal})`.mapWith(Number);
  const topProducts = await db
    .select({
      productId: items.productId,
      productName: items.productName,
      unit: items.unit,
      qtySold: sql`sum(${items.quantity})`.mapWith(Number),
      revenue,
    })
    .from(items)
    .innerJoin(scoped, eq(scoped.id, items.invoiceId))
    .groupBy(items.productId, items.productName, items.unit)
    .orderBy(desc(revenue), items.productName, items.unit, items.productId)
    .limit(5);
  return {
    periodLabel,
    totalOrders,
    totalRevenue,
    topProducts,
  };
}
