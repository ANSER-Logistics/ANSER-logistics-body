import { beforeEach, afterEach, vi, expect, it } from "vitest";
vi.mock("@/server/db/client", () => import("@test/db"));
import { db, resetDb } from "@test/db";
import { warehouses, products, salesInvoices, inventoryTransactions } from "@/server/db/schema";
import { getReportSummary } from "@/server/reports";
import * as clock from "@/server/vnTime";

beforeEach(resetDb);
afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

it.each(["2024-03-01", "2025-03-01", "2027-01-01", "2026-05-01"])(
  "giữ kỳ báo cáo khi tải qua 0 giờ ngày %s",
  async (day) => {
    const midnight = Date.parse(day + "T00:00:00+07:00");
    const createdAt = new Date(midnight - 7 * clock.DAY_MS);
    const [w] = await db.insert(warehouses).values({ name: "A" }).returning();
    const [p] = await db.insert(products).values({ code: "D", name: "Dầu", warehouseId: w.id }).returning();
    await db.insert(salesInvoices).values({ customerName: "Lan", warehouseId: w.id, total: 100000, createdAt });
    await db.insert(inventoryTransactions).values({ productId: p.id, type: "import", quantity: 1, createdAt });

    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(midnight - 1);
    // Sang ngày mới sau khi xác định ngày đầu kỳ, trước khi dựng biểu đồ.
    const original = clock.vnStartOfDay;
    vi.spyOn(clock, "vnStartOfDay").mockImplementationOnce((d) => {
      const start = original(d);
      vi.setSystemTime(midnight + 1);
      return start;
    });
    const report = await getReportSummary();
    expect(report.revenue7Days).toBe(100000);
    expect(report.byWarehouse[0].revenue7Days).toBe(100000);
    expect(report.dailyRevenue.map((x) => x.a)).toEqual([100000, 0, 0, 0, 0, 0, 0]);
    expect(report.dailyFlow.map((x) => x.a)).toEqual([1, 0, 0, 0, 0, 0, 0]);
    const next = await getReportSummary();
    expect(next.revenue7Days).toBe(0);
    expect(next.dailyRevenue.every((x) => x.a === 0)).toBe(true);
    expect(next.dailyFlow.every((x) => x.a === 0)).toBe(true);
  },
);
