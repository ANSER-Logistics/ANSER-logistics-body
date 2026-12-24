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
    useRef: (value: unknown) => {
      const i = harness.index++;
      return (harness.states[i] ??= { current: value });
    },
  };
});

beforeEach(() => {
  harness.states = [];
  harness.effects = [];
  vi.stubGlobal("React", React);
});
afterEach(() => vi.unstubAllGlobals());

// Props khác nhau theo loại phần tử React.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Element = React.ReactElement<Record<string, any>>;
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
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams() }));
vi.mock("@/server/db/client", () => import("@test/db"));
vi.mock("@/server/session", () => ({
  requireSessionUser: async () => ({ user: { role: "admin" } }),
  requireAdminUser: async () => ({ user: { role: "admin" } }),
}));
import Products from "@/app/dashboard/products/page";
import { db, resetDb } from "@test/db";
import { categories, products, warehouses } from "@/server/db/schema";
import { createTransaction } from "@/server/store/inventory";
import { createProduct, listProducts } from "@/server/store/products";
import { POST } from "@/app/api/products/route";
import { DELETE, PATCH } from "@/app/api/products/[id]/route";
beforeEach(resetDb);
afterEach(() => vi.useRealTimers());
const view = () => render((Products().props.children as React.ReactElement).type as () => unknown);
const submit = (root: unknown) => find(root, (e) => e.type === "form").props.onSubmit({ preventDefault() {} });
async function init() {
  const [w] = await db.insert(warehouses).values({ name: "Kho A" }).returning();
  const [cat] = await db.insert(categories).values({ name: "Phụ tùng" }).returning();
  const [p] = await db
    .insert(products)
    .values({ code: "SP-1", name: "Dầu", warehouseId: w.id, unit: "lít", price: 30000, stock: 0 })
    .returning();
  await createTransaction({
    productId: p.id,
    expectedWarehouseId: p.warehouseId,
    type: "import",
    quantity: 10,
    unitCost: 10000,
  });
  const data = await listProducts();
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, opts?: RequestInit) => {
      if (opts?.method === "PATCH")
        return PATCH(new Request("http://localhost" + url, opts), { params: Promise.resolve({ id: p.id }) });

      return Response.json({ warehouses: [w], categories: [cat], products: data, invoices: [], customers: [] });
    }),
  );
  vi.useFakeTimers({ toFake: ["setTimeout"] });
  view();
  for (const f of harness.effects) f();
  await vi.advanceTimersByTimeAsync(300);
  vi.useRealTimers();
  find(view(), (e) => e.props.title === "Sửa").props.onClick();
  find(view(), (e) => e.type === "input" && e.props.value === "Dầu").props.onChange({ target: { value: "Dầu mới" } });
  return { p, cat };
}
it("đổi tên giữ giá vốn sau phiếu nhập và giữ trạng thái chưa phân loại", async () => {
  const { p } = await init();
  await createTransaction({
    productId: p.id,
    expectedWarehouseId: p.warehouseId,
    type: "import",
    quantity: 10,
    unitCost: 20000,
  });
  await submit(view());
  expect(await listProducts()).toMatchObject([{ cost: 15000, stock: 20, name: "Dầu mới", categoryId: null }]);
});
it("ngăn cập nhật cả form khi giá vốn đã thay đổi", async () => {
  const { p } = await init();
  find(view(), (e) => e.type === "input" && e.props.value === "10000").props.onChange({ target: { value: "12000" } });
  await createTransaction({
    productId: p.id,
    expectedWarehouseId: p.warehouseId,
    type: "import",
    quantity: 10,
    unitCost: 20000,
  });
  await submit(view());
  expect(JSON.stringify(view())).toContain("Sản phẩm đã thay đổi");
  expect(await listProducts()).toMatchObject([{ name: "Dầu", cost: 15000 }]);
});
it("cho chủ động xoá giá vốn và chọn danh mục", async () => {
  const { cat } = await init();
  find(view(), (e) => e.type === "input" && e.props.value === "10000").props.onChange({ target: { value: "" } });
  find(
    find(view(), (e) => e.type === "form"),
    (e) => e.type === "select" && e.props.value === "",
  ).props.onChange({ target: { value: cat.id } });
  await submit(view());
  expect(await listProducts()).toMatchObject([{ cost: null, categoryId: cat.id }]);
});
it("phân biệt giá vốn chưa biết với giá bằng 0", async () => {
  const { p } = await init();
  const save = (cost: number | null, expectedCost: number | null) =>
    PATCH(
      new Request("http://localhost/api/products/" + p.id, {
        method: "PATCH",
        body: JSON.stringify({ cost, expectedCost }),
      }),
      { params: Promise.resolve({ id: p.id }) },
    );
  expect((await save(null, 10000)).status).toBe(200);
  expect((await save(5000, 0)).status).toBe(409);
  expect((await save(0, null)).status).toBe(200);
  expect(await listProducts()).toMatchObject([{ cost: 0 }]);
});

it("hiện lý do khi API từ chối xoá sản phẩm đã có phiếu kho", async () => {
  const [w] = await db.insert(warehouses).values({ name: "Kho A" }).returning();
  const p = await createProduct({ warehouseId: w.id, name: "Dầu", unit: "L", stock: 10, price: 30000 });
  const data = await listProducts();
  const alert = vi.fn();
  vi.stubGlobal("alert", alert);
  vi.stubGlobal("confirm", () => true);
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_url: string, opts?: RequestInit) => {
      if (opts?.method === "DELETE") {
        return DELETE(new Request("http://localhost", opts), { params: Promise.resolve({ id: p.id }) });
      }
      return Response.json({ warehouses: [w], categories: [], products: data, invoices: [], customers: [] });
    }),
  );
  vi.useFakeTimers({ toFake: ["setTimeout"] });
  view();
  for (const effect of harness.effects) effect();
  await vi.advanceTimersByTimeAsync(300);
  vi.useRealTimers();

  await find(view(), (element) => element.props.title === "Xoá").props.onClick();

  expect(alert).toHaveBeenCalledWith("Không xoá được vì sản phẩm đã có phiếu kho. Xoá sẽ làm mất lịch sử nhập xuất.");
});

it("tạo hàng chưa phân loại và hàng có danh mục", async () => {
  const [w] = await db.insert(warehouses).values({ name: "A" }).returning();
  const [cat] = await db.insert(categories).values({ name: "Oil" }).returning();
  const statuses: number[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, opts?: RequestInit) => {
      if (opts?.method === "POST") {
        const r = await POST(new Request("http://localhost" + url, opts));
        statuses.push(r.status);
        return r;
      }
      return Response.json({ warehouses: [w], categories: [cat], products: [] });
    }),
  );
  vi.useFakeTimers({ toFake: ["setTimeout"] });
  view();
  for (const f of harness.effects) f();
  await vi.advanceTimersByTimeAsync(300);
  vi.useRealTimers();
  find(view(), (e) => e.type === "button" && String(e.props.children).includes("Thêm sản phẩm")).props.onClick();
  const form = () => find(view(), (e) => e.type === "form");
  const set = (e: Element, value: string) => e.props.onChange({ target: { value } });
  set(
    find(form(), (e) => e.type === "input" && e.props.value === ""),
    "Oil",
  );
  set(
    find(form(), (e) => e.type === "input" && e.props.placeholder?.includes("Chai")),
    "L",
  );
  const sel = find(form(), (e) => e.type === "select" && e.props.value === cat.id);
  expect(find(sel, (e) => e.type === "option" && e.props.children === "Chưa phân loại").props.value).toBe("");
  set(sel, "");
  await form().props.onSubmit({ preventDefault() {} });
  expect((await db.select().from(products))[0].categoryId).toBeNull();
  find(view(), (e) => e.type === "button" && String(e.props.children).includes("Thêm sản phẩm")).props.onClick();
  set(
    find(form(), (e) => e.type === "input" && e.props.value === ""),
    "Oil 2",
  );
  set(
    find(form(), (e) => e.type === "input" && e.props.placeholder?.includes("Chai")),
    "L",
  );

  await form().props.onSubmit({ preventDefault() {} });
  expect(statuses).toEqual([201, 201]);
  expect((await db.select().from(products)).find((p) => p.name === "Oil 2")?.categoryId).toBe(cat.id);
});
