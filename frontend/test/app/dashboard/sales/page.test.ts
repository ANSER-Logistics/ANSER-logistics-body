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

import Sales from "@/app/dashboard/sales/page";
const sales = () => render(Sales);
async function init() {
  vi.useFakeTimers({ toFake: ["setTimeout"] });
  vi.stubGlobal(
    "fetch",
    vi.fn(async () =>
      Response.json({ products: [{ id: "A", code: "A", price: 30000, name: "Dầu", stock: 10, unit: "lít" }] }),
    ),
  );
  sales();
  harness.effects[0]();
  await vi.advanceTimersByTimeAsync(1);
  vi.useRealTimers();
  setName("Lan");
}
function setName(value: string) {
  find(sales(), (e) => e.type === "input" && e.props.required && e.props.type === undefined).props.onChange({
    target: { value },
  });
}
afterEach(() => vi.useRealTimers());
function deferred() {
  let resolve!: (r: Response) => void;
  const promise = new Promise<Response>((r) => {
    resolve = r;
  });
  return { promise, resolve };
}

vi.mock("@/server/db/client", () => import("@test/db"));
vi.mock("@/server/session", () => ({ requireSessionUser: async () => ({ user: { role: "admin" } }) }));
import { db, resetDb } from "@test/db";
import { products, warehouses, salesInvoices } from "@/server/db/schema";
import { POST } from "@/app/api/sales/invoices/route";
const submit = () => find(sales(), (e) => e.type === "form").props.onSubmit({ preventDefault() {} });
const locked = () => find(sales(), (e) => e.type === "fieldset").props.disabled;
it("khoá toàn bộ form khi chờ và mở lại sau phản hồi", async () => {
  await init();
  const post = deferred();
  vi.stubGlobal(
    "fetch",
    vi
      .fn()
      .mockReturnValueOnce(post.promise)
      .mockImplementation(async () => Response.json({})),
  );
  const job = submit();
  expect(locked()).toBe(true);
  post.resolve(Response.json({}, { status: 201 }));
  await job;
  expect(locked()).toBe(false);
  expect(JSON.stringify(sales())).not.toContain("Lan");
});
it("giữ dữ liệu và mở lại form khi mất mạng", async () => {
  await init();
  vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
  await submit();
  expect(locked()).toBe(false);
  expect(JSON.stringify(sales())).toContain("Lan");
});
it("không gửi tên trắng", async () => {
  await init();
  setName("   ");
  const mock = vi.fn();
  vi.stubGlobal("fetch", mock);
  await submit();
  expect(mock).not.toHaveBeenCalled();
});
it("từ chối tên trắng trước khi trừ tồn và chuẩn hoá tên đúng", async () => {
  await resetDb();
  const [w] = await db.insert(warehouses).values({ name: "Kho A" }).returning();
  const [p] = await db
    .insert(products)
    .values({ code: "SP-1", name: "Dầu", warehouseId: w.id, price: 30000, stock: 10 })
    .returning();
  const send = (customerName: unknown) =>
    POST(
      new Request("http://localhost/api/sales/invoices", {
        method: "POST",
        body: JSON.stringify({
          customerName,
          dueDate: "2099-01-01",
          items: [{ productId: p.id, quantity: 1, expectedUnitPrice: 30000 }],
        }),
      }),
    );
  for (const invalid of ["   ", "\t", 42, null]) expect((await send(invalid)).status).toBe(400);
  expect(await db.select().from(salesInvoices)).toHaveLength(0);
  expect(await db.select().from(products)).toMatchObject([{ stock: 10 }]);
  expect((await send("  Lan  ")).status).toBe(201);
  expect(await db.select().from(salesInvoices)).toMatchObject([{ customerName: "Lan" }]);
});

it.each(["503", "offline", "invalid"])("đã lưu, thử lại riêng danh sách khi GET lỗi %s", async (mode) => {
  await init();
  let writes = 0,
    reads = 0;
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, opts?: RequestInit) => {
      if (opts?.method === "POST") {
        writes++;
        return Response.json({}, { status: 201 });
      }
      if (url.includes("invoices")) {
        reads++;
        if (reads === 1) {
          if (mode === "offline") throw new Error("offline");
          return Response.json({}, { status: mode === "503" ? 503 : 200 });
        }
        return Response.json({ invoices: [{ id: "1", customerName: "Lan", total: 30000, createdAt: "2026-01-01" }] });
      }
      return Response.json({ products: [{ id: "A", price: 30000 }], customers: [], warehouses: [] });
    }),
  );
  await submit();
  expect(find(sales(), (e) => e.props.role === "status").props.children).toBe("Đã lưu hoá đơn.");
  expect(JSON.stringify(sales())).not.toContain("Chưa có hoá đơn nào.");
  expect(JSON.stringify(sales())).not.toContain("Mất kết nối.");
  await find(sales(), (e) => e.props.children === "Thử lại").props.onClick();
  expect(find(sales(), (e) => e.props.children === "Lan")).toBeTruthy();
  expect(writes).toBe(1);
  expect(reads).toBe(2);
});
