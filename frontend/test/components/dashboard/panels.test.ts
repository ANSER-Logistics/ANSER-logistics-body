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
    useRef: (value: unknown) => ({ current: value }),
  };
});

import EinvoicePanel from "@/components/dashboard/EinvoicePanel";
import BookAuditPanel from "@/components/dashboard/BookAuditPanel";
import BrainProfitPanel from "@/components/dashboard/BrainProfitPanel";
beforeEach(() => {
  harness.states = [];
  harness.effects = [];
  vi.stubGlobal("React", React);
});
afterEach(() => vi.unstubAllGlobals());

// Props khác nhau giữa các phần tử trong cây React.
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
function fileInput(root: unknown) {
  return find(root, (e) => e.type === "input" && e.props.type === "file");
}
const file = (n: string) => new File(["test"], n);
it("xoá kết luận kiểm sổ khi đổi tệp", async () => {
  let page = render(BookAuditPanel);
  const oldInput = find(
    page,
    (e) => e.type === "label" && JSON.stringify(e.props.children).includes("Bản xuất CŨ hơn"),
  );
  const newInput = find(
    page,
    (e) => e.type === "label" && JSON.stringify(e.props.children).includes("Bản xuất MỚI hơn"),
  );
  fileInput(oldInput).props.onChange({ target: { files: [file("A.xlsx")] } });
  fileInput(newInput).props.onChange({ target: { files: [file("B.xlsx")] } });
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue(
      Response.json({
        warnings: [],
        findings: [],
        summary: {
          so_sánh_được: true,
          kỳ_bắt_đầu: "2026-10-01",
          bản_trước_đến: "2026-10-31",
          bản_sau_đến: "2026-11-30",
          số_mã_so_được: 10,
          có_sửa_hồi_tố: false,
          tổng_tiền_ảnh_hưởng: 0,
        },
      }),
    ),
  );
  await byText(render(BookAuditPanel), "So hai bản").props.onClick();
  page = render(BookAuditPanel);
  const newLabel = find(
    page,
    (e) => e.type === "label" && JSON.stringify(e.props.children).includes("Bản xuất MỚI hơn"),
  );
  expect(JSON.stringify(page)).toContain("Hai bản khớp nhau hoàn toàn");
  fileInput(newLabel).props.onChange({ target: { files: [file("C.xlsx")] } });
  page = render(BookAuditPanel);
  expect(JSON.stringify(page)).toContain("C.xlsx");
  expect(JSON.stringify(page)).not.toContain("Hai bản khớp nhau hoàn toàn");
});
import { KhungTaiFile } from "@/components/dashboard/FindingList";
import ObligationsPanel from "@/components/dashboard/ObligationsPanel";
it("khoá chọn XML trong khi đọc", () => {
  const input = find(render(EinvoicePanel), (e) => e.type === KhungTaiFile);
  const props = input.props as Parameters<typeof KhungTaiFile>[0];
  expect(fileInput(KhungTaiFile({ ...props, busy: true })).props.disabled).toBe(true);
});
it("khoá kỳ lợi nhuận trong khi tính", () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(() => new Promise(() => {})),
  );
  byText(render(BrainProfitPanel), "Tính lãi gộp").props.onClick();
  expect(find(render(BrainProfitPanel), (e) => e.type === "select").props.disabled).toBe(true);
});
it("khoá khoảng ngày đến khi nhận kết quả", async () => {
  vi.useFakeTimers();
  try {
    vi.stubGlobal("window", { localStorage: { getItem: () => null } });
    let resolve!: (r: Response) => void;
    vi.stubGlobal(
      "fetch",
      vi.fn(
        () =>
          new Promise<Response>((r) => {
            resolve = r;
          }),
      ),
    );
    render(ObligationsPanel);
    harness.effects[0]();
    await vi.advanceTimersByTimeAsync(0);
    const locked = () => find(render(ObligationsPanel), (e) => e.type === "select").props.disabled;
    expect(locked()).toBe(true);
    resolve(Response.json({ tinh_den: "2026-12-20", muc: [], can_bo_sung: [], luu_y: [] }));
    await vi.advanceTimersByTimeAsync(0);
    expect(locked()).toBe(false);
  } finally {
    vi.useRealTimers();
  }
});
