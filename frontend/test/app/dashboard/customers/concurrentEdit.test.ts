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

// Props phụ thuộc phần tử trong cây React.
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

vi.mock("@/server/db/client", () => import("@test/db"));
vi.mock("@/server/session", () => ({ requireAdminUser: async () => ({ user: { role: "admin" } }) }));
import { resetDb } from "@test/db";
import { createCustomer, getCustomerById, listCustomers } from "@/server/store/customers";
import { PATCH } from "@/app/api/customers/[id]/route";
import Customers from "@/app/dashboard/customers/page";
afterEach(() => {
  vi.clearAllTimers();
  vi.useRealTimers();
});
function mockRead(key: string, read: (url: string, init?: RequestInit) => Promise<Response>) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) =>
      url.startsWith("/api/" + key)
        ? read(url, init)
        : Response.json({ warehouses: [{ id: "w", name: "Kho" }], categories: [] }),
    ),
  );
}
async function start(page: () => unknown) {
  render(page);
  for (const f of harness.effects) f();
  await vi.advanceTimersByTimeAsync(251);
  return render(page);
}
const nameField = (ui: unknown) => find(ui, (e) => e.type === "input" && e.props.required);
const submit = (ui: unknown) => find(ui, (e) => e.type === "form").props.onSubmit({ preventDefault() {} });
const edit = (ui: unknown) => find(ui, (e) => e.props.title === "Sửa").props.onClick();
it("đổi tên từ form cũ giữ mã số thuế vừa lưu", async () => {
  vi.useRealTimers();
  await resetDb();
  const h = await createCustomer({ name: "Lan", phone: "0900000000" });
  const patch = (body: string) =>
    PATCH(new Request("http://localhost", { method: "PATCH", body }), { params: Promise.resolve({ id: h.id }) });
  const initial = await listCustomers();
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  let sent: unknown;
  mockRead("customers", async (url, init) => {
    if (init?.method === "PATCH") {
      sent = JSON.parse(String(init.body));
      return patch(String(init.body));
    }
    return Response.json({ customers: initial });
  });
  edit(await start(Customers));
  vi.useRealTimers();
  const a = await patch(
    JSON.stringify({ taxCode: "0990002918", phone: "0911111111", expected: { taxCode: null, phone: h.phone } }),
  );
  const before = await getCustomerById(h.id);
  expect(a.status).toBe(200);
  expect(before.taxCode).toBe("0990002918");
  nameField(render(Customers)).props.onChange({ target: { value: "Lan mới" } });
  await submit(render(Customers));
  const after = await getCustomerById(h.id);
  expect(sent).toEqual({ name: "Lan mới", expected: { name: "Lan" } });
  expect(after).toMatchObject({ name: "Lan mới", taxCode: "0990002918", phone: "0911111111" });
});

it("hai lần sửa cùng số điện thoại từ null chỉ một lần thành công", async () => {
  await resetDb();
  const h = await createCustomer({ name: "Lan" });
  const patch = (phone: string | null, expected: string | null) =>
    PATCH(
      new Request("http://localhost", {
        method: "PATCH",
        body: JSON.stringify({ phone, expected: { phone: expected } }),
      }),
      { params: Promise.resolve({ id: h.id }) },
    );
  const results = await Promise.all([patch("111", null), patch("222", null)]);
  expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
  const saved = await getCustomerById(h.id);
  expect(saved.phone).toBe(results[0].ok ? "111" : "222");
  expect((await patch(null, saved.phone)).status).toBe(200);
  expect((await getCustomerById(h.id)).phone).toBeNull();
});
