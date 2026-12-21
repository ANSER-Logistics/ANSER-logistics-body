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

import Legal from "@/components/dashboard/LegalUpdatesPanel";
beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-03-05T00:10:00+07:00"));
});
afterEach(() => {
  vi.clearAllTimers();
  vi.useRealTimers();
});
function deferred() {
  let resolve!: (r: Response) => void;
  const promise = new Promise<Response>((r) => {
    resolve = r;
  });
  return { resolve, promise };
}
async function start(page: () => unknown) {
  render(page);
  for (const f of harness.effects) f();
  await vi.advanceTimersByTimeAsync(251);
  return render(page);
}
function legal(code: string) {
  return Response.json({
    kiem_luc: code === "BanMoi" ? "2026-03-05T00:40:00+07:00" : "2026-03-05T00:10:00+07:00",
    nguon: [],
    luu_y: [],
    van_ban: [
      {
        khoa: code,
        so_hieu: code,
        trich_yeu: code,
        co_the_lien_quan: true,
        ngay_ban_hanh: "2026-02-01",
        ngay_hieu_luc: "2026-03-05",
        url: "https://example.org",
      },
    ],
  });
}
it("bỏ lượt tự kiểm khi Kiểm ngay đang chạy", async () => {
  const auto = deferred();
  const manual = deferred();
  const fn = vi
    .fn()
    .mockResolvedValueOnce(legal("BanDau"))
    .mockReturnValueOnce(manual.promise)
    .mockReturnValueOnce(auto.promise);
  vi.stubGlobal("fetch", fn);
  await start(Legal);
  await vi.advanceTimersByTimeAsync(1799000);
  const click = find(render(Legal), (e) => e.props.children === "Kiểm ngay").props.onClick();
  await vi.advanceTimersByTimeAsync(1200);

  expect(fn.mock.calls.map((c) => JSON.parse(c[1].body).lamMoi)).toEqual([false, true]);
  manual.resolve(legal("BanMoi"));
  await click;
  expect(JSON.stringify(render(Legal))).toContain("BanMoi");
  await vi.advanceTimersByTimeAsync(1800000);
  expect(fn).toHaveBeenCalledTimes(3);
  auto.resolve(legal("BanCu"));
  await vi.advanceTimersByTimeAsync(1);
  const ui = JSON.stringify(render(Legal));
  expect(ui).toContain("BanMoi");
  expect(ui).not.toContain("BanCu");
  expect(ui).toContain("bản cũ hơn");
});
it("cho thử lại sau lỗi và giữ dữ liệu nếu thời điểm không hợp lệ", async () => {
  const fn = vi
    .fn()
    .mockResolvedValueOnce(legal("BanDau"))
    .mockRejectedValueOnce(new Error("offline"))
    .mockResolvedValueOnce(Response.json({}))
    .mockResolvedValueOnce(legal("BanMoi"));
  vi.stubGlobal("fetch", fn);
  await start(Legal);
  const click = () => find(render(Legal), (e) => e.props.children === "Kiểm ngay").props.onClick();
  await click();
  expect(JSON.stringify(render(Legal))).toContain("offline");
  await click();
  expect(JSON.stringify(render(Legal))).toContain("BanDau");
  await click();
  expect(JSON.stringify(render(Legal))).toContain("BanMoi");
});
