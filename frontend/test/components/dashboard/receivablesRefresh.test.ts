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

beforeEach(() => {
  harness.states = [];
  harness.effects = [];
  vi.stubGlobal("React", React);
});
afterEach(() => vi.unstubAllGlobals());

// Props của các phần tử trong cây React khác nhau.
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

vi.mock("next/navigation", () => ({ useRouter: () => ({}), usePathname: () => "/dashboard/receivables" }));
import Panel from "@/components/dashboard/ReceivablesPanel";
import Pay from "@/components/dashboard/ThanhToanHoaDon";
import Detail from "@/components/dashboard/ChiTietHoaDon";
import Topbar from "@/components/dashboard/Topbar";
import { RECEIVABLES_CHANGED } from "@/lib/receivablesEvents";
beforeEach(() => {
  vi.stubGlobal("window", new EventTarget());
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});
async function mount(fn: () => unknown) {
  render(fn);
  for (const effect of harness.effects) effect();
  await vi.advanceTimersByTimeAsync(1);
  return render(fn);
}
const page = () => Detail({ id: "a", dong: () => {} });
const data = {
  invoice: { id: "a", total: 100000, customerName: "Lan", createdAt: "2026-03-04T01:00Z" },
  payments: [],
  items: [],
};
it("sau khi thu, ẩn form cũ nếu tải lỗi và cho đọc lại mà không ghi lần nữa", async () => {
  const changed = vi.fn();
  window.addEventListener(RECEIVABLES_CHANGED, changed);
  const fetchMock = vi
    .fn()
    .mockResolvedValueOnce(Response.json(data))
    .mockResolvedValueOnce(Response.json({ message: "Lỗi tải lại" }, { status: 503 }))
    .mockResolvedValueOnce(Response.json({ ...data, payments: [{ amount: 100000 }] }));
  vi.stubGlobal("fetch", fetchMock);
  const first = await mount(page);
  await find(first, (e) => e.type === Pay).props.taiLai();
  expect(changed).toHaveBeenCalledTimes(1);
  const error = render(page);
  expect(JSON.stringify(error)).toContain("Lỗi tải lại");
  expect(() => find(error, (e) => e.type === Pay)).toThrow("Element not found");
  await find(error, (e) => e.props.children === "Tải lại hoá đơn").props.onClick();
  const next = render(page);
  expect(JSON.stringify(next)).not.toContain("Lỗi tải lại");
  expect(find(next, (e) => e.type === Pay).props.data.payments).toEqual([{ amount: 100000 }]);
  expect(changed).toHaveBeenCalledTimes(1);
  expect(fetchMock).toHaveBeenCalledTimes(3);
});

import RetryProfile from "@/components/dashboard/ProfileModal";
const retryUser = { firstName: "Lan", lastName: "Trần", phone: null, email: "lan@example.test" };
it.each(["503", "offline"])("mở lại hồ sơ sau lỗi %s", async (kind) => {
  const read = vi.fn();
  if (kind === "503") read.mockResolvedValueOnce(new Response(null, { status: 503 }));
  else read.mockRejectedValueOnce(new Error("offline"));
  read.mockResolvedValueOnce(Response.json({ user: retryUser }));
  vi.stubGlobal("fetch", (url: string) =>
    url.includes("chiDem") ? Promise.resolve(Response.json({ summary: {} })) : read(),
  );
  const top = await mount(Topbar);
  find(top, (e) => e.props["aria-label"] === "Menu tài khoản").props.onClick();
  find(render(Topbar), (e) => e.props.children === "Hồ sơ của tôi").props.onClick();
  await find(render(Topbar), (e) => e.props.children === "Tải lại hồ sơ").props.onClick();
  expect(find(render(Topbar), (e) => e.type === RetryProfile).props.user).toEqual(retryUser);
});
it.each(["Lưu thông tin", "Đổi mật khẩu"])("mất kết nối khi %s vẫn cho thử lại", async (label) => {
  const saved = vi.fn();
  const show = () => render(() => RetryProfile({ user: retryUser, onUpdated: saved, onClose: vi.fn() }));
  const btn = () => find(show(), (e) => e.type === "button" && e.props.children === label);
  const fields: Element[] = [];
  find(show(), (e) => {
    if (e.props.type === "password") fields.push(e);
    return fields.length === 3;
  });
  fields.forEach((input, i) => input.props.onChange({ target: { value: i ? "new-test" : "old-test" } }));
  find(show(), (e) => e.props.value === "Lan").props.onChange({ target: { value: "Mai" } });
  const send = vi
    .fn()
    .mockRejectedValueOnce(new Error("offline"))
    .mockResolvedValueOnce(Response.json({ user: retryUser }));
  vi.stubGlobal("fetch", send);
  await btn().props.onClick();
  expect(btn().props.disabled).toBe(false);
  expect(JSON.stringify(show())).toContain("Mất kết nối");
  expect(saved).not.toHaveBeenCalled();
  await btn().props.onClick();
  expect(send).toHaveBeenCalledTimes(2);
  expect(send.mock.calls[0][1].body).toBe(send.mock.calls[1][1].body);
  expect(JSON.stringify(show())).not.toContain("Mất kết nối");
});
const count = (n: number) => Response.json({ summary: { overdue: { count: n } } });
const bell = () => find(render(Topbar), (e) => e.props.href === "/dashboard/receivables").props.title;
it.each([503, 200])("không giữ số quá hạn cũ khi tải lại trả %i", async (status) => {
  const read = vi
    .fn()
    .mockResolvedValueOnce(count(1))
    .mockResolvedValueOnce(status === 503 ? new Response(null, { status }) : count(0));
  vi.stubGlobal("fetch", (url: string) =>
    url.includes("chiDem") ? read() : Promise.resolve(new Response(null, { status: 401 })),
  );
  await mount(Topbar);
  expect(bell()).toContain("1 hoá đơn");
  window.dispatchEvent(new Event(RECEIVABLES_CHANGED));
  await vi.advanceTimersByTimeAsync(1);
  expect(read).toHaveBeenCalledTimes(2);
  expect(bell()).toBe("Công nợ phải thu");
});
it("bỏ qua phản hồi chuông cũ đến sau khi đổi hạn", async () => {
  let resolve!: (r: Response) => void;
  const old = new Promise<Response>((r) => {
    resolve = r;
  });
  const read = vi.fn().mockReturnValueOnce(old).mockResolvedValueOnce(count(2));
  vi.stubGlobal("fetch", (url: string) =>
    url.includes("chiDem") ? read() : Promise.resolve(new Response(null, { status: 401 })),
  );
  await mount(Topbar);
  window.dispatchEvent(new Event(RECEIVABLES_CHANGED));
  await vi.advanceTimersByTimeAsync(1);
  resolve(count(1));
  await vi.advanceTimersByTimeAsync(1);
  expect(bell()).toContain("2 hoá đơn");
});

function table(amount: number) {
  const all = { count: amount ? 1 : 0, amount };
  return Response.json({
    summary: { all, overdue: all, dueSoon: all },
    openingDebt: { count: 0 },
    noDueDate: { count: 0 },
    items: amount
      ? [
          {
            invoiceId: "a",
            customerName: "Lan",
            createdAt: "2026-03-03T17:05Z",
            dueDate: "2026-03-10",
            total: 100000,
            paid: 100000 - amount,
            remaining: amount,
            daysLeft: 1,
          },
        ]
      : [],
  });
}
it.each(["ok", "503", "network"])("bảng đã thu đủ bỏ qua phản hồi cũ %s", async (kind) => {
  let resolve!: (r: Response) => void;
  let reject!: (error: Error) => void;
  const old = new Promise<Response>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValueOnce(table(100000)).mockReturnValueOnce(old).mockResolvedValueOnce(table(0)),
  );
  const initial = await mount(Panel);
  find(initial, (e) => e.props.children === "Thu tiền").props.onClick();
  const reload = find(render(Panel), (e) => e.type === Detail).props.khiDoi;
  const first = reload();
  await reload();
  if (kind === "network") reject(new Error("Mất mạng"));
  else resolve(kind === "503" ? Response.json({ message: "Lỗi cũ" }, { status: 503 }) : table(60000));
  await first;
  expect(JSON.stringify(render(Panel))).toContain("Không có hoá đơn có hạn nào còn nợ");
});
it("ngày bán lúc 00h05 ngày 4/3 theo giờ Việt Nam", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(table(100000)));
  const initial = await mount(Panel);
  expect(find(initial, (e) => e.type === "td" && e.props.children === "4/3/2026")).toBeDefined();
});

const draftUser = { firstName: "Minh", lastName: "Trần", phone: null, email: "minh@example.test" };
function draftForm() {
  return render(() => RetryProfile({ user: draftUser, onUpdated: vi.fn(), onClose: vi.fn() }));
}
it("khoá tên khi lưu và bỏ thông báo đã lưu khi sửa tiếp", async () => {
  vi.stubGlobal("fetch", async () => Response.json({ user: draftUser }));
  const name = () => find(draftForm(), (e) => e.props.value === "Minh");
  const request = find(draftForm(), (e) => e.props.children === "Lưu thông tin").props.onClick();
  expect(name().props.disabled).toBe(true);
  await request;
  expect(name().props.disabled).toBe(false);
  expect(JSON.stringify(draftForm())).toContain("Đã lưu.");
  name().props.onChange({ target: { value: "Mai" } });
  expect(JSON.stringify(draftForm())).not.toContain("Đã lưu.");
});
it("chỉ khoá ba ô mật khẩu trong lúc chờ", async () => {
  vi.stubGlobal("fetch", async () => Response.json({ user: draftUser }));
  function passwords() {
    const fields: Element[] = [];
    find(draftForm(), (e) => {
      if (e.props.type === "password") fields.push(e);
      return fields.length === 3;
    });
    return fields;
  }
  passwords().forEach((input, i) => input.props.onChange({ target: { value: i ? "new-test" : "old-test" } }));
  const request = find(draftForm(), (e) => e.type === "button" && e.props.children === "Đổi mật khẩu").props.onClick();
  expect(passwords().every((e) => e.props.disabled)).toBe(true);
  await request;
  expect(passwords().every((e) => !e.props.disabled && e.props.value === "")).toBe(true);
  expect(JSON.stringify(draftForm())).toContain("Đã đổi mật khẩu.");
  passwords()[0].props.onChange({ target: { value: "next-test" } });
  expect(JSON.stringify(draftForm())).not.toContain("Đã đổi mật khẩu.");
});
