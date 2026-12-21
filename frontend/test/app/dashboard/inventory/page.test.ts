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
function byText(root: unknown, text: string) {
  return find(
    root,
    (e) => e.type === "button" && typeof e.props.children === "string" && e.props.children.includes(text),
  );
}
function deferred() {
  let resolve!: (r: Response) => void;
  const promise = new Promise<Response>((r) => {
    resolve = r;
  });
  return { promise, resolve };
}
import Inv from "@/app/dashboard/inventory/page";

const page = () => render(Inv);
const choose = (id: string) => find(page(), (e) => Array.isArray(e.props.selectedIds)).props.onChange([id]);
const item = (id: string) => ({ id, warehouseId: id, code: id, name: "Dầu", stock: 10, unit: "lít", price: 20000 });
const resp = (id: string) => Response.json({ products: [item(id)] });
const open = () =>
  find(page(), (e) => e.type === "button" && JSON.stringify(e.props.children).includes("Tạo phiếu")).props.onClick();
const submit = () => find(page(), (e) => e.type === "form").props.onSubmit({ preventDefault() {} });
async function start() {
  vi.useFakeTimers();
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValueOnce(
      Response.json({
        warehouses: [
          { id: "A", name: "A" },
          { id: "B", name: "B" },
        ],
      }),
    ),
  );
  page();
  harness.effects[0]();
  await vi.advanceTimersByTimeAsync(0);
}
async function load() {
  page();
  harness.effects[1]();
  await vi.advanceTimersByTimeAsync(0);
}
afterEach(() => vi.useRealTimers());
it("bỏ phản hồi kho A đến sau khi chọn B", async () => {
  await start();
  const old = deferred();
  const mock = vi
    .fn()
    .mockReturnValueOnce(old.promise)
    .mockResolvedValueOnce(resp("B"))
    .mockResolvedValueOnce(Response.json({}))
    .mockResolvedValueOnce(resp("B"));
  vi.stubGlobal("fetch", mock);
  choose("A");
  await load();
  choose("B");
  await load();
  old.resolve(resp("A"));
  await vi.advanceTimersByTimeAsync(0);
  expect(find(page(), (e) => Array.isArray(e.props.selectedIds)).props.selectedIds).toEqual(["B"]);
  open();
  await submit();
  expect(JSON.parse(mock.mock.calls[2][1].body).productId).toBe("B");
});
it("xoá số lượng và giá nháp khi đổi kho", async () => {
  await start();
  const mock = vi
    .fn()
    .mockResolvedValueOnce(resp("A"))
    .mockResolvedValueOnce(resp("B"))
    .mockResolvedValueOnce(Response.json({}))
    .mockResolvedValueOnce(resp("B"));
  vi.stubGlobal("fetch", mock);
  choose("A");
  await load();
  open();
  find(page(), (e) => e.type === "input" && e.props.type === "number" && e.props.min === 0).props.onChange({
    target: { value: "85000" },
  });
  find(page(), (e) => e.type === "input" && e.props.type === "number" && e.props.value === "1").props.onChange({
    target: { value: "7" },
  });
  find(page(), (e) => e.type === "button" && e.props["aria-label"] === "Đóng phiếu").props.onClick();
  choose("B");
  await load();
  open();
  expect(find(page(), (e) => e.type === "input" && e.props.type === "number" && e.props.min !== 0).props.value).toBe(
    "1",
  );
  await submit();
  expect(JSON.parse(mock.mock.calls[2][1].body)).toMatchObject({ productId: "B", unitCost: null });
});
it("mở lại được phiếu sau khi mất mạng", async () => {
  await start();
  vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(resp("A")).mockRejectedValueOnce(new TypeError("offline")));
  choose("A");
  await load();
  open();
  await submit();
  expect(JSON.stringify(page())).toContain("Kiểm tra lịch sử");
  find(page(), (e) => e.type === "button" && e.props["aria-label"] === "Đóng phiếu").props.onClick();
  open();
  expect(byText(page(), "Tạo phiếu").props.disabled).toBe(false);
});

it("chặn tạo phiếu khi đang đổi kho hoặc tải lỗi", async () => {
  await start();
  vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(resp("A")).mockRejectedValueOnce(new Error("offline")));
  choose("A");
  await load();
  choose("B");
  const disabled = () =>
    find(page(), (e) => e.type === "button" && JSON.stringify(e.props.children).includes("Tạo phiếu")).props.disabled;
  expect(disabled()).toBe(true);
  await load();
  expect(disabled()).toBe(true);
  expect(byText(page(), "Thử lại")).toBeDefined();
});

it.each(["500", "offline", "invalid"])("tải lại kho sau lỗi %s trước khi đọc sản phẩm", async (kind) => {
  vi.useFakeTimers();
  const request = vi.fn();
  if (kind === "offline") request.mockRejectedValueOnce(new Error("offline"));
  else request.mockResolvedValueOnce(Response.json({ message: "failed" }, { status: kind === "500" ? 500 : 200 }));
  request
    .mockResolvedValueOnce(Response.json({ warehouses: [{ id: "A", name: "A" }] }))
    .mockResolvedValueOnce(resp("A"));
  vi.stubGlobal("fetch", request);
  expect(find(page(), (e) => e.props.role === "status")).toBeTruthy();
  harness.effects[0]();
  await vi.advanceTimersByTimeAsync(0);
  await load();
  expect(request).toHaveBeenCalledTimes(1);
  expect(find(page(), (e) => e.props.role === "alert")).toBeTruthy();
  byText(page(), "Thử lại").props.onClick();
  page();
  harness.effects[0]();
  await vi.advanceTimersByTimeAsync(0);
  await load();
  expect(request.mock.calls.map(([url]) => url)).toEqual([
    "/api/warehouses",
    "/api/warehouses",
    "/api/products?warehouseIds=A",
  ]);
});
it("danh sách kho rỗng vẫn cho mở bộ chọn", async () => {
  vi.useFakeTimers();
  vi.stubGlobal("fetch", async () => Response.json({ warehouses: [] }));
  page();
  harness.effects[0]();
  await vi.advanceTimersByTimeAsync(0);
  expect(find(page(), (e) => Array.isArray(e.props.selectedIds)).props.selectedIds).toEqual([]);
});
