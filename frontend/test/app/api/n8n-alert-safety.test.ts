import { readFileSync } from "node:fs";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
vi.mock("@/server/db/client", () => import("@test/db"));
vi.mock("@/server/session", () => ({ requireAdminUser: async () => ({ user: { role: "admin" } }) }));
import { db, resetDb } from "@test/db";
import { products, warehouses } from "@/server/db/schema";
import { createRule } from "@/server/store/automation";
import { GET as lowStock } from "@/app/api/n8n/internal/low-stock/route";
import { POST as runRule } from "@/app/api/automation/rules/[id]/run/route";
beforeEach(resetDb);
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});
function code(file: string, id: string) {
  const json = JSON.parse(readFileSync("n8n-workflows/" + file + ".json", "utf8"));
  return Function("$input", "$", json.nodes.find((n: { id: string }) => n.id === id).parameters.jsCode);
}
it("một sản phẩm khớp hai ngưỡng chỉ có một item với ngưỡng cao nhất", async () => {
  const [w] = await db.insert(warehouses).values({ name: "A" }).returning();
  await db.insert(products).values({ code: "A", name: "Oil", warehouseId: w.id, stock: 10 });
  await createRule({ name: "General", thresholdQty: 20 });
  await createRule({ name: "Specific", thresholdQty: 15, warehouseId: w.id });
  vi.stubEnv("N8N_INTERNAL_TOKEN", "test-internal");
  const r = await lowStock(
    new Request("http://localhost?warehouseId=" + w.id, { headers: { "x-internal-token": "test-internal" } }),
  );
  expect(await r.json()).toMatchObject({ count: 1, items: [{ code: "A", threshold: 20 }] });
});
it("hai kho cùng thấp tạo hai email đúng kho, escape tên hàng", () => {
  const warehouses = [
    { id: "A", name: "Kho <A>", notification_email: "a@example.invalid" },
    { id: "B", name: "Kho B", notification_email: "b@example.invalid" },
  ];
  const inputs = warehouses.map((w) => ({
    json: {
      warehouseId: w.id,
      items: [{ name: "<b>Oil " + w.id + "</b>", code: w.id, stock_quantity: 1, threshold: 10 }],
    },
  }));
  const result = code("low_stock_alert", "ls-format")({ all: () => inputs }, () => ({
    first: () => ({ json: { warehouses } }),
  }));
  expect(result).toHaveLength(2);
  expect(result.map((r: { json: { email_to: string } }) => r.json.email_to)).toEqual([
    "a@example.invalid",
    "b@example.invalid",
  ]);
  expect(result[0].json.email_html).toContain("&lt;b&gt;Oil A");
  expect(result[0].json.email_html).not.toContain("Oil B");
  expect(result[1].json.email_html).toContain("Oil B");
});
it("chạy thử Welcome chuyển email đã cấu hình và báo lỗi khi thiếu", async () => {
  const r = await createRule({ name: "Welcome", type: "customer_welcome", n8nWorkflowId: "wf1", enabled: true });
  vi.stubEnv("N8N_API_URL", "http://n8n.invalid");
  vi.stubEnv("N8N_API_KEY", "test");
  vi.stubEnv("N8N_WEBHOOK_URL", "http://n8n.invalid/webhook");
  vi.stubEnv("N8N_NOTIFY_EMAIL", "");
  const mock = vi.fn().mockResolvedValue(Response.json({ success: true }));
  vi.stubGlobal("fetch", mock);
  const ctx = { params: Promise.resolve({ id: r.id }) };
  expect((await runRule(new Request("http://localhost"), ctx)).status).toBe(400);
  expect(mock).not.toHaveBeenCalled();
  vi.stubEnv("N8N_NOTIFY_EMAIL", "a@example.invalid");
  expect((await runRule(new Request("http://localhost"), ctx)).status).toBe(200);
  expect(JSON.parse(mock.mock.calls[0][1].body).notify_email).toBe("a@example.invalid");
});
it("escape nội dung email khách và báo cáo ngày/tuần/tháng", () => {
  const body = {
    name: "<b>Test</b>",
    phone: "&",
    email: "a@example.invalid",
    address: "<x>",
    notify_email: "a@example.invalid",
  };
  const welcome = code("new_customer_welcome", "nc-format")({ first: () => ({ json: { body } }) }, null);
  expect(welcome[0].json.email_html).toContain("&lt;b&gt;Test&lt;/b&gt;");
  expect(welcome[0].json.email_html).not.toContain("<b>Test</b>");
  for (const [file] of [
    ["daily_sales_report", "ds-format"],
    ["weekly_sales_report", "ws-format"],
    ["monthly_sales_report", "ms-format"],
  ]) {
    const json = JSON.parse(readFileSync("n8n-workflows/" + file + ".json", "utf8"));
    const node = json.nodes.find((n: { parameters?: { jsCode?: string } }) =>
      n.parameters?.jsCode?.includes("email_html"),
    );
    const fn = code(file, node.id);
    const result = fn({ first: () => ({ json: { warehouses: [] } }) }, () => ({
      first: () => ({
        json: {
          period: "<x>",
          summary: {},
          top_products: [{ product_name: "<b>Oil</b>", qty_sold: 1, unit: "<kg>", revenue: 100 }],
        },
      }),
    }));
    expect(result[0].json.email_html).toContain("&lt;b&gt;Oil&lt;/b&gt;");
    expect(result[0].json.email_html).not.toContain("<b>Oil</b>");
    expect(result[0].json.email_html).toContain("1 &lt;kg&gt;");
    expect(result[0].json.email_html).toContain("&lt;x&gt;");
  }
});
