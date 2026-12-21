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

vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams() }));
import Customers from "@/app/dashboard/customers/page";
import Products from "@/app/dashboard/products/page";
const Product = () => ((Products().props.children as React.ReactElement).type as () => unknown)();
beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-03-05T00:10:00+07:00"));
});
afterEach(() => {
  vi.clearAllTimers();
  vi.useRealTimers();
});
const row = (name: string) => ({
  name,
  id: name,
  invoiceCount: 0,
  totalSpent: 0,
  price: 5000,
  unit: "kg",
  stock: 5,
  warehouseId: "w",
});
function deferred() {
  let resolve!: (r: Response) => void;
  const promise = new Promise<Response>((r) => {
    resolve = r;
  });
  return { resolve, promise };
}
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
for (const [key, page, empty] of [
  ["customers", Customers, "Chưa có khách hàng nào."],
  ["products", Product, "Chưa có sản phẩm nào."],
] as const) {
  const list = (name: string) => Response.json({ [key]: [row(name)] });
  const search = () => find(render(page), (e) => e.type === "input" && e.props.placeholder?.startsWith("Tìm"));
  it(key + " đảo thứ tự phản hồi tìm kiếm", async () => {
    const old = deferred();
    const recent = deferred();
    mockRead(key, async (url) =>
      url.includes("search=An") ? old.promise : url.includes("search=Binh") ? recent.promise : list("start"),
    );
    await start(page);
    // React dọn effect của từ khoá trước khi chạy effect mới.
    let cleanup: void | (() => void) = undefined;
    for (const value of ["An", "Binh"]) {
      search().props.onChange({ target: { value } });
      render(page);
      cleanup?.();
      cleanup = harness.effects.at(-1)!();
      await vi.advanceTimersByTimeAsync(251);
    }
    recent.resolve(list("Binh"));
    await vi.advanceTimersByTimeAsync(1);
    expect(find(render(page), (e) => e.key === "Binh")).toBeTruthy();
    old.resolve(list("An"));
    await vi.advanceTimersByTimeAsync(1);
    edit(render(page));

    expect(search().props.value).toBe("Binh");
    expect(nameField(render(page)).props.value).toBe("Binh");
  });
  it(key + " báo lỗi 503 thay vì hiện danh sách trống", async () => {
    mockRead(key, async () => Response.json({ message: "Lỗi máy chủ" }, { status: 503 }));
    const ui = JSON.stringify(await start(page));
    expect(ui).not.toContain(empty);
    expect(ui).toContain("Không tải được danh sách");
    mockRead(key, async () => list("An"));
    find(render(page), (e) => e.props.children === "Thử lại").props.onClick();
    render(page);
    harness.effects.at(-1)!();
    await vi.advanceTimersByTimeAsync(251);
    expect(find(render(page), (e) => e.key === "An")).toBeTruthy();
  });
  it(key + " mở lại nút sau khi mất mạng", async () => {
    mockRead(key, async (_, init) => {
      if (init?.method) throw new TypeError("offline");
      return list("An");
    });
    edit(await start(page));
    nameField(render(page)).props.onChange({ target: { value: "An mới" } });
    await submit(render(page));
    await vi.advanceTimersByTimeAsync(5000);
    const btn = find(render(page), (e) => e.props.type === "submit");
    expect(btn.props.disabled).toBe(false);
    expect(JSON.stringify(render(page))).toContain("Mất kết nối");
  });
  it(key + " không cho đóng hoặc sửa nháp trong lúc lưu", async () => {
    const save = deferred();
    mockRead(key, async (_, init) => (init?.method ? save.promise : list("An")));
    edit(await start(page));
    nameField(render(page)).props.onChange({ target: { value: "An mới" } });
    const pending = submit(render(page));
    const busy = render(page);
    expect(find(busy, (e) => e.type === "fieldset").props.disabled).toBe(true);
    expect(
      find(
        busy,
        (e) =>
          e.type === "button" && String(e.props.className).startsWith("rounded-lg p-1 text-zinc-400 hover:text-white"),
      ).props.disabled,
    ).toBe(true);
    save.resolve(Response.json({}));
    await pending;
    expect(() => nameField(render(page))).toThrow("Element not found");
  });
}
