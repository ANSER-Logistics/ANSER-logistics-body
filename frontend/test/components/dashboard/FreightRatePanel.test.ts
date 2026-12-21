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
function fileInput(root: unknown) {
  return find(root, (e) => e.type === "input" && e.props.type === "file");
}
const file = (n: string) => new File(["test"], n);

import F from "@/components/dashboard/FreightRatePanel";
async function setup() {
  const view = () => render(F);
  fileInput(view()).props.onChange({ target: { files: [file("rates.xlsx")] } });
  vi.stubGlobal(
    "fetch",
    vi
      .fn()
      .mockResolvedValueOnce(
        Response.json({ ok: true, dong: [{ nha_xe: "X", diem_di: "A", diem_den: "B", gia: 100000 }], findings: [] }),
      ),
  );
  await byText(view(), "Nạp bảng giá").props.onClick();
  const input = (k: string, v: string) =>
    find(view(), (e) => e.type === "input" && (e.props.list === k || e.props.placeholder === k)).props.onChange({
      target: { value: v },
    });
  input("diem-di", "A");
  input("diem-den", "B");
  input("5 tấn, 1T25, cont 20", "5 tấn");

  const compare = () => byText(view(), "So giá").props.onClick();
  const change = () => input("diem-den", "C");
  return { view, compare, change };
}
const response = () => Response.json({ ngay_so: "2026-12-21", nhom: [{ gia: 100000 }] });
it("xoá giá khi đổi điểm đến sau khi so", async () => {
  const { view, compare, change } = await setup();
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(response()));
  await compare();
  expect(find(view(), (e) => !!e.props.kq).props.kq.nhom[0].gia).toBe(100000);
  change();
  expect(find(view(), (e) => e.props.list === "diem-den").props.value).toBe("C");
  expect(JSON.stringify(view())).not.toContain('"kq":');
});
it.each(["đổi tuyến", "bỏ tệp", "đổi đơn vị", "đổi bí danh"])("bỏ qua giá trả muộn khi %s", async (action) => {
  const { view, compare, change } = await setup();
  const pending = deferred();
  vi.stubGlobal("fetch", vi.fn().mockReturnValue(pending.promise));
  const job = compare();
  if (action === "đổi tuyến") change();
  if (action === "bỏ tệp") byText(view(), "Bỏ tệp").props.onClick();
  if (action === "đổi đơn vị")
    find(view(), (e) => e.type === "select" && e.props.value === "chuyen").props.onChange({ target: { value: "km" } });
  if (action === "đổi bí danh") find(view(), (e) => e.type === "textarea").props.onChange({ target: { value: "A=X" } });
  pending.resolve(response());
  await job;
  expect(JSON.stringify(view())).not.toContain('"kq":');
});
it("không hiện lỗi của tuyến trước", async () => {
  const { view, compare, change } = await setup();
  const pending = deferred();
  vi.stubGlobal("fetch", vi.fn().mockReturnValue(pending.promise));
  const job = compare();
  change();
  pending.resolve(Response.json({ error: "Lỗi tuyến B" }, { status: 400 }));
  await job;
  expect(JSON.stringify(view())).not.toContain("Lỗi tuyến B");
});
