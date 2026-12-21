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

// Props phụ thuộc từng phần tử trong cây React.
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

import Automation from "@/app/dashboard/automation/page";
const page = () => render(Automation);
const card = (id: string) => find(page(), (e) => e.key === id);
async function init() {
  vi.useFakeTimers();
  const rules = ["A", "B"].map((id) => ({
    id,
    name: "Rule " + id,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    enabled: true,
    n8nWorkflowId: id,
    type: "sales_report_monthly",
  }));
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => Response.json({ rules, configured: true, connected: true })),
  );
  page();
  for (const fx of harness.effects) fx();
  await vi.advanceTimersByTimeAsync(0);
}
afterEach(() => {
  vi.useRealTimers();
});
it.each([200, 502])("bỏ qua lịch sử A trả muộn với HTTP %i", async (status) => {
  await init();
  const a = deferred();
  const b = deferred();
  vi.stubGlobal("fetch", vi.fn().mockReturnValueOnce(a.promise).mockReturnValueOnce(b.promise));
  const one = byText(card("A"), "Lịch sử").props.onClick();
  find(page(), (e) => e.type === "button" && String(e.props.className).includes("rounded-lg p-1 ")).props.onClick();
  const two = byText(card("B"), "Lịch sử").props.onClick();
  b.resolve(Response.json({ executions: [{ id: "execB", status: "success" }] }));
  await two;
  expect(JSON.stringify(page())).toContain("execB");
  a.resolve(Response.json({ message: "Lỗi A", executions: [{ id: "execA", status: "error" }] }, { status }));
  await one;
  const title = find(page(), (e) => e.type === "h2" && JSON.stringify(e.props.children).includes("Lịch sử chạy"));

  expect(JSON.stringify(title)).toContain("Rule B");
  expect(JSON.stringify(page())).toContain("execB");
  expect(JSON.stringify(page())).not.toMatch(/execA|Lỗi A/);
});
it("đổi giờ vẫn giữ ngày 15 của lịch tháng", async () => {
  await init();
  const f = vi
    .fn()
    .mockResolvedValueOnce(Response.json({ hour: 9, day: 15 }))
    .mockResolvedValueOnce(Response.json({ message: "ok" }));
  vi.stubGlobal("fetch", f);
  await byText(card("A"), "Đặt giờ chạy").props.onClick();
  find(card("A"), (e) => e.type === "select" && e.props.value === 9).props.onChange({ target: { value: "10" } });
  await byText(card("A"), "Lưu").props.onClick();
  expect(JSON.parse(f.mock.calls[1][1].body)).toEqual({ hour: 10, day: 15 });
});
it("không cho lưu lịch mặc định khi mất kết nối", async () => {
  await init();
  vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
  await byText(card("A"), "Đặt giờ chạy").props.onClick();
  expect(() => byText(card("A"), "Lưu")).toThrow("Element not found");
  expect(JSON.stringify(page())).toContain("Không đọc được lịch chạy.");
});
it("lịch A về sau không mở lại form A", async () => {
  await init();
  const a = deferred();
  vi.stubGlobal(
    "fetch",
    vi
      .fn()
      .mockReturnValueOnce(a.promise)
      .mockResolvedValueOnce(Response.json({ hour: 9, day: 15 })),
  );
  const first = byText(card("A"), "Đặt giờ chạy").props.onClick();
  await byText(card("B"), "Đặt giờ chạy").props.onClick();
  a.resolve(Response.json({ hour: 20, day: 1 }));
  await first;
  expect(find(card("B"), (e) => e.type === "select").props.value).toBe(15);
});
