import { it, expect, vi } from "vitest";
import { eq } from "drizzle-orm";
vi.mock("@/server/db/client", () => (process.env.BODY_PG_TEST_DB ? import("@test/postgresLocks") : import("@test/db")));
const actor = vi.hoisted(() => ({ id: "a", role: "admin" }));
vi.mock("@/server/session", () => ({ requireSessionUser: async () => ({ user: actor }) }));
import { db } from "@/server/db/client";
import {
  warehouses,
  products,
  inventoryTransactions,
  invoicePayments,
  salesInvoices,
  salesInvoiceItems,
} from "@/server/db/schema";
import { POST as stock } from "@/app/api/inventory/transactions/route";
import { POST as sale } from "@/app/api/sales/invoices/route";
import { POST as pay } from "@/app/api/sales/invoices/[id]/payments/route";
const req = (body: unknown, key: string) =>
  new Request("http://localhost/api/test", {
    method: "POST",
    headers: { "Idempotency-Key": key },
    body: JSON.stringify(body),
  });
async function setup() {
  const [w] = await db.insert(warehouses).values({ name: crypto.randomUUID() }).returning();
  const [p] = await db
    .insert(products)
    .values({ name: "Oil", code: crypto.randomUUID(), unit: "L", warehouseId: w.id, price: 25000, stock: 0 })
    .returning();
  const move = (key: string, type = "import", quantity = 10) =>
    stock(req({ type, productId: p.id, expectedWarehouseId: w.id, quantity, unitCost: 10000 }, key));
  return { p, move };
}
async function retry(send: () => Promise<Response>) {
  const pair = await Promise.all([send(), send()]);
  expect(pair.map((r) => r.status).sort()).toEqual([201, 409]);
  const original = await pair.find((r) => r.status === 201)!.json();
  const id = (original.invoice ?? original.transaction ?? original.payment).id;
  expect((await pair.find((r) => r.status === 409)!.json()).recordId).toBe(id);
  const again = await send();
  expect(again.status).toBe(409);
  expect(again.headers.get("Idempotency-Replayed")).toBe("true");
  expect((await again.json()).recordId).toBe(id);
  return id as string;
}
it("gửi đồng thời rồi gửi lại chỉ ghi một phiếu, hoá đơn hoặc khoản thu", async () => {
  const { p, move } = await setup();
  const key = crypto.randomUUID();
  await retry(() => move(key));
  const out = crypto.randomUUID();
  await retry(() => move(out, "export", 2));
  const id = await retry(() => sale(req({ customerName: "Lan", items: [{ productId: p.id, quantity: 4 }] }, key)));
  expect(await db.select().from(salesInvoices).where(eq(salesInvoices.id, id))).toHaveLength(1);
  expect(await db.select().from(salesInvoiceItems).where(eq(salesInvoiceItems.productId, p.id))).toHaveLength(1);
  expect(await db.select().from(inventoryTransactions).where(eq(inventoryTransactions.productId, p.id))).toHaveLength(
    3,
  );
  expect(Number((await db.select().from(products).where(eq(products.id, p.id)))[0].stock)).toBe(4);
  await retry(() => pay(req({ amount: 20000, method: "cash" }, key), { params: Promise.resolve({ id }) }));
  expect(
    (await db.select().from(invoicePayments).where(eq(invoicePayments.invoiceId, id))).map((x) => x.amount),
  ).toEqual([20000]);
});
it("mã sai bị từ chối, rollback cho phép thử lại, mã mới và tài khoản khác ghi độc lập", async () => {
  const { move } = await setup();
  const key = crypto.randomUUID();
  expect((await move("bad")).status).toBe(400);
  expect((await move(key, "export", 1)).status).toBe(409);
  expect((await move(crypto.randomUUID())).status).toBe(201);
  expect((await move(key, "export", 1)).status).toBe(201);
  expect((await move(key, "export", 2)).status).toBe(409);
  expect((await move(crypto.randomUUID(), "export", 1)).status).toBe(201);
  actor.id = "b";
  try {
    expect((await move(key, "export", 1)).status).toBe(201);
  } finally {
    actor.id = "a";
  }
});
it("hai lần bán độc lập cùng nội dung vẫn tạo hai hoá đơn", async () => {
  const { p, move } = await setup();
  await move(crypto.randomUUID());
  const body = { customerName: "Lan", items: [{ productId: p.id, quantity: 4 }] };
  const make = () => sale(req(body, crypto.randomUUID()));
  const first = await make();
  const second = await make();
  expect([first.status, second.status]).toEqual([201, 201]);
  expect((await first.json()).invoice.id).not.toBe((await second.json()).invoice.id);
  expect(Number((await db.select().from(products).where(eq(products.id, p.id)))[0].stock)).toBe(2);
});
