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

import Panel from "@/components/dashboard/ObligationsPanel";
import Profile from "@/components/dashboard/HoSoNghiaVu";
afterEach(() => vi.useRealTimers());
const panel = () => render(Panel);
const profile = () => find(panel(), (e) => e.type === Profile).props;
const input = () => Profile(profile() as Parameters<typeof Profile>[0]);
const save = () => find(panel(), (e) => e.props.children === "Lưu và tính lại").props.onClick();
const change = (e: Element, value: string) => e.props.onChange({ target: { value } });
async function mount(fn: () => unknown) {
  vi.useFakeTimers({ toFake: ["setTimeout"] });
  fn();
  harness.effects[0]();
  await vi.advanceTimersByTimeAsync(5);
  vi.useRealTimers();
}
async function legal(initial?: unknown) {
  let saved = initial;
  const sent: { hoSo: { tinh?: string }; soNgay: number }[] = [];
  vi.stubGlobal("window", {
    localStorage: { getItem: () => JSON.stringify(saved), setItem: (_: string, v: string) => (saved = JSON.parse(v)) },
  });
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_: string, init: RequestInit) => {
      sent.push(JSON.parse(String(init.body)));
      return Response.json({ muc: [], can_bo_sung: [], luu_y: [], tinh_den: "2026-12-21" });
    }),
  );
  await mount(panel);
  if (initial) find(panel(), (e) => typeof e.props["aria-expanded"] === "boolean").props.onClick();
  return { sent, stored: () => saved };
}

it("đổi khoảng chỉ xem thử, lưu sau khi tính thành công", async () => {
  const { stored, sent } = await legal({ tinh: "Hà Nội" });
  change(
    find(input(), (e) => e.props.value === "Hà Nội"),
    "Đà Nẵng",
  );
  vi.useFakeTimers();
  change(
    find(panel(), (e) => e.type === "select" && e.props.value === 60),
    "30",
  );
  await vi.advanceTimersByTimeAsync(5);
  expect(stored()).toEqual({ tinh: "Hà Nội" });
  expect(sent.at(-1)).toMatchObject({ hoSo: { tinh: "Đà Nẵng" }, soNgay: 30 });
  await save();
  expect(stored()).toEqual({ tinh: "Đà Nẵng" });
});
it.each(["422", "offline", "invalid"])("giữ bản trước khi lưu lỗi %s", async (mode) => {
  const { stored } = await legal({ tinh: "Hà Nội" });
  change(
    find(input(), (e) => e.props.value === "Hà Nội"),
    "Đà",
  );
  if (mode === "offline") vi.mocked(fetch).mockRejectedValueOnce(new Error("offline"));
  else
    vi.mocked(fetch).mockResolvedValueOnce(
      Response.json({ detail: "invalid" }, { status: mode === "422" ? 422 : 200 }),
    );
  await save();
  expect(stored()).toEqual({ tinh: "Hà Nội" });
  expect(profile().hoSo.tinh).toBe("Đà");
});
it.each([
  { phuong_tien: {} },
  { tong_tai_san: {} },
  { phuong_tien: [null] },
  { tong_tai_san: [{ nam: 2025, so_tien: {} }] },
])("mở hồ sơ lỗi %o vẫn giữ tỉnh", async (bad) => {
  const old = { tinh: "Hà Nội", ...bad };
  const { stored } = await legal(old);
  expect(() => input()).not.toThrow();
  expect(profile().hoSo).toEqual({ tinh: "Hà Nội" });
  expect(find(panel(), (e) => e.props.role === "alert")).toBeTruthy();
  expect(stored()).toEqual(old);
  await save();
  expect(stored()).toEqual({ tinh: "Hà Nội" });
});
