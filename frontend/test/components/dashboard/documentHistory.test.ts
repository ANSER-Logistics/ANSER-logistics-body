import React from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const harness = vi.hoisted(() => ({
  states: [] as unknown[],
  index: 0,
  effects: [] as Array<() => (() => void) | void>,
}));
vi.mock("react", async (original) => {
  const actual = await original<typeof import("react")>();
  return {
    ...actual,
    useState(initial: unknown) {
      const id = harness.index++;
      if (id >= harness.states.length) harness.states[id] = typeof initial === "function" ? initial() : initial;
      return [
        harness.states[id],
        (value: unknown) => {
          harness.states[id] = typeof value === "function" ? value(harness.states[id]) : value;
        },
      ];
    },
    useMemo: (fn: () => unknown) => fn(),
    useCallback: (fn: unknown) => fn,
    useEffect: (effect: () => (() => void) | void) => harness.effects.push(effect),
    useRef: (value: unknown) => ({ current: value }),
  };
});

beforeEach(() => {
  harness.states = [];
  harness.effects = [];
  vi.stubGlobal("React", React);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

type Element = React.ReactElement<{
  children?: unknown;
  doi: (x: Partial<import("@/components/dashboard/BoLocLichSu").BoLoc>) => void;
  loc: { trang: number };
  tong: number;
  goiY?: string;
}>;
function find(root: unknown, predicate: (e: Element) => boolean): Element {
  const visit = (node: unknown): Element | undefined => {
    if (Array.isArray(node)) {
      for (const x of node) {
        const got = visit(x);
        if (got) return got;
      }
    } else if (React.isValidElement(node)) {
      const e = node as Element;
      if (predicate(e)) return e;
      return visit(e.props.children);
    }
    return undefined;
  };
  const result = visit(root);
  if (!result) throw new Error("Element not found");
  return result;
}
function render(Component: () => unknown) {
  harness.index = 0;
  harness.effects = [];
  return Component();
}

vi.mock("@/server/db/client", () => import("@test/db"));
vi.mock("@/server/session", () => ({
  getSessionUser: async () => ({ role: "admin" }),
  requireAdminUser: async () => ({ user: { role: "admin" } }),
  requireSessionUser: async () => ({ user: { role: "admin" } }),
}));
import { db, resetDb } from "@test/db";
import { eq } from "drizzle-orm";
import { salesInvoices, inventoryTransactions, customers } from "@/server/db/schema";
import { createProduct } from "@/server/store/products";
import { createWarehouse } from "@/server/store/warehouses";
import { createInvoice } from "@/server/store/sales";
import { searchInvoices } from "@/server/store/history";

import { PATCH } from "@/app/api/products/[id]/route";
import { GET as balance } from "@/app/api/inventory/reconcile/route";
import { GET as tx } from "@/app/api/inventory/transactions/route";
import { GET as invoices } from "@/app/api/sales/invoices/route";
import { duLieuBieuMau } from "@/server/bieuMau";
import Tickets from "@/components/dashboard/LichSuPhieu";
import Sales from "@/components/dashboard/LichSuHoaDon";
import { PhanTrang } from "@/components/dashboard/BoLocLichSu";
beforeEach(resetDb);
afterEach(() => vi.useRealTimers());
const req = (q: string) => new Request("http://localhost/?" + q);
const options = { trang: 1, moiTrang: 50 };
async function fixture() {
  const a = await createWarehouse("Kho A"),
    b = await createWarehouse("Kho B");
  const p = await createProduct({ name: "Dầu", unit: "lít", stock: 10, price: 30000, cost: 20000, warehouseId: a.id });
  const [c] = await db.insert(customers).values({ name: "An", taxCode: "0100109106" }).returning();
  const sale = () =>
    createInvoice({
      customerId: c.id,
      customerName: c.name,
      dueDate: new Date("2027-01-01"),
      items: [{ productId: p.id, quantity: 2 }],
    });
  const h = await sale();
  const move = async () =>
    expect(
      (
        await PATCH(new Request("http://localhost", { method: "PATCH", body: JSON.stringify({ warehouseId: b.id }) }), {
          params: Promise.resolve({ id: p.id }),
        })
      ).status,
    ).toBe(409);
  return { a, b, p, c, h, sale, move };
}
it("giữ phiếu và hoá đơn tại kho ban đầu", async () => {
  const { a, b, h, move } = await fixture();
  const tickets = async (id: string, page = true) =>
    (await (await tx(req("warehouseIds=" + id + (page ? "&page=1" : "")))).json()).transactions;
  expect(await tickets(a.id)).toHaveLength(2);
  await move();
  expect(await tickets(a.id)).toHaveLength(2);
  expect(await tickets(b.id)).toHaveLength(0);
  expect(await tickets(b.id, false)).toHaveLength(0);
  expect(await tickets(a.id)).toContainEqual(
    expect.objectContaining({ sourceId: h.id, warehouseName: a.name, quantity: -2 }),
  );
  expect((await searchInvoices({ ...options, warehouseIds: [a.id] })).invoices[0].id).toBe(h.id);
  expect(
    (await db.select().from(inventoryTransactions).where(eq(inventoryTransactions.type, "adjustment")))[0].warehouseId,
  ).toBe(a.id);
});
it("đối soát đúng kho khi từ chối đổi kho", async () => {
  const { a, b, move } = await fixture();
  await move();
  const check = async (id: string) => (await balance(req("warehouseId=" + id))).json();
  expect(await check(a.id)).toMatchObject({ totalProductsChecked: 1, mismatchCount: 0 });
  expect(await check(b.id)).toMatchObject({ totalProductsChecked: 0, mismatchCount: 0 });
  expect(await db.select().from(inventoryTransactions)).toHaveLength(2);
});
it("control: true quantity imbalance and product filter", async () => {
  const { p, a } = await fixture();
  const check = async () => (await balance(req("productId=" + p.id))).json();
  expect((await check()).mismatchCount).toBe(0);
  await db
    .insert(inventoryTransactions)
    .values({ productId: p.id, warehouseId: a.id, type: "adjustment", quantity: 1 });
  expect((await check()).mismatches[0]).toMatchObject({ productStock: 8, ledgerBalance: 9, diff: -1 });
});
it("phân biệt hai hoá đơn cùng giây trên biên bản", async () => {
  const { h, sale } = await fixture();
  const h2 = await sale();
  expect(h.id).not.toBe(h2.id);
  await db
    .update(salesInvoices)
    .set({ createdAt: new Date("2026-03-31T17:30:00.100Z") })
    .where(eq(salesInvoices.id, h.id));
  await db
    .update(salesInvoices)
    .set({ createdAt: new Date("2026-03-31T17:30:00.900Z") })
    .where(eq(salesInvoices.id, h2.id));
  const rows = (await duLieuBieuMau({ mau: "doi_chieu_cong_no", invoiceId: h.id })).hoa_don!;
  expect(rows).toHaveLength(2);
  expect(rows.map((row) => row.so).sort()).toEqual([h.id, h2.id].map((id) => "Bán lúc 00:30:00 · " + id).sort());
  expect(rows[0]).toMatchObject({ ngay: "2026-04-01", tong: 60000 });
});
it("đổi kho về trang 1 và giữ từ khoá", async () => {
  const { a, b, p } = await fixture();
  await db
    .insert(inventoryTransactions)
    .values(Array.from({ length: 49 }, () => ({ productId: p.id, type: "import", quantity: 1, warehouseId: a.id })));
  await createProduct({ name: "B", unit: "lít", price: 2000, stock: 1, warehouseId: b.id });
  const results = await Promise.all(
    [{ id: a.id + "," + b.id }, { id: a.id + "," + b.id }, b, b].map(async (w, i) =>
      (await tx(req("warehouseIds=" + w.id + "&page=" + [1, 2, 2, 1][i]))).json(),
    ),
  );
  expect(results.map((x) => x.total)).toEqual([52, 52, 1, 1]);
  const mock = vi
    .fn()
    .mockResolvedValueOnce(Response.json(results[0]))
    .mockResolvedValueOnce(Response.json(results[1]))
    .mockResolvedValueOnce(Response.json(results[3]));
  vi.stubGlobal("fetch", mock);
  vi.useFakeTimers();
  const page = (id: string) => render(() => Tickets({ warehouseIds: id.split(","), khoaTaiLai: 0 }));
  const load = async (id: string) => {
    page(id);
    harness.effects[0]();
    await vi.advanceTimersByTimeAsync(251);
    return page(id);
  };
  const nav = (ui: unknown) => find(ui, (e) => e.type === PhanTrang).props;
  const both = a.id + "," + b.id;
  const first = nav(await load(both));
  first.doi({ trang: 2, chu: "B", tu: "2020-01-01" });
  await load(both);
  const ui = await load(b.id);
  const props = nav(ui);
  expect(mock.mock.calls[2][0]).toContain("page=1&");
  expect(mock.mock.calls[2][0]).toContain("from=2020-01-01&q=B");
  expect(props.loc.trang).toBe(1);
  expect(props.tong).toBe(1);
  expect(results[3].transactions).toHaveLength(1);
});
it.each(["invoice", "ticket"])("VN date filter vs local display %s", async (kind) => {
  const { a } = await fixture();
  const createdAt = new Date("2026-03-31T17:30:00Z");
  await db.update(salesInvoices).set({ createdAt });
  await db.update(inventoryTransactions).set({ createdAt });
  const route = kind === "invoice" ? invoices : tx;
  const data = await (await route(req("page=1&from=2026-04-01&to=2026-04-01"))).json();
  expect(data.total).toBe(kind === "invoice" ? 1 : 2);
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => Response.json(data)),
  );
  vi.useFakeTimers();
  const page = () =>
    render(() => (kind === "invoice" ? Sales({ khoaTaiLai: 0 }) : Tickets({ warehouseIds: [a.id], khoaTaiLai: 0 })));
  page();
  harness.effects[0]();
  await vi.advanceTimersByTimeAsync(251);
  const filter = find(page(), (e) => typeof e.props.doi === "function" && !!e.props.goiY);
  filter.props.doi({ tu: "2026-04-01", den: "2026-04-01" });
  page();
  harness.effects[0]();
  await vi.advanceTimersByTimeAsync(251);
  expect(vi.mocked(fetch).mock.calls.at(-1)?.[0]).toContain("from=2026-04-01&to=2026-04-01");
  const shown = find(page(), (e) => e.type === "td" && String(e.props.children).includes("2026")).props.children;
  expect(shown).toBe(createdAt.toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" }));
});
it("cho đổi kho sản phẩm trống chưa có phiếu và chặn khi đã bán hết", async () => {
  const { a, b, p, move } = await fixture();
  const empty = await createProduct({ name: "Trống", unit: "lít", stock: 0, price: 1000, warehouseId: a.id });
  const change = async (id: string, warehouseId: string) =>
    PATCH(new Request("http://localhost", { method: "PATCH", body: JSON.stringify({ warehouseId }) }), {
      params: Promise.resolve({ id }),
    });
  expect((await change(empty.id, b.id)).status).toBe(200);
  expect((await change(p.id, a.id)).status).toBe(200);
  await createInvoice({ customerName: "An", items: [{ productId: p.id, quantity: 8 }] });
  await move();
});
