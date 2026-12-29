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

const quote = () => find(sales(), (e) => !!e.props.yeuCau).props;
const change = (value: string) =>
  find(sales(), (e) => e.type === "input" && e.props.type === "number").props.onChange({ target: { value } });
it.each(["-2", "", "0", "0.0001", "100000000000"])("chặn cả báo giá nếu dòng đầu có số lượng %s", async (value) => {
  await init();
  find(sales(), (e) => e.type === "button" && JSON.stringify(e.props.children).includes("Thêm dòng")).props.onClick();
  change(value);
  expect(quote().khoa).toBe(true);
  expect(find(sales(), (e) => e.props.role === "alert").props.children).toContain(1);
  change("2");
  expect(quote().khoa).toBe(false);
  expect(quote().yeuCau().items).toEqual([
    { productId: "A", expectedUnitPrice: 30000, quantity: 2 },
    { productId: "A", expectedUnitPrice: 30000, quantity: 1 },
  ]);
});
it("giữ số lượng lẻ hợp lệ", async () => {
  await init();
  change("2.755");
  expect(quote().khoa).toBe(false);
  expect(quote().yeuCau().items[0].quantity).toBe(2.755);
});
