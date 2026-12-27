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
      const id = harness.index++;
      return (harness.states[id] ??= { current: value });
    },
  };
});

beforeEach(() => {
  harness.states = [];
  harness.effects = [];
  vi.stubGlobal("React", React);
});
afterEach(() => vi.unstubAllGlobals());

// Props phụ thuộc vào loại phần tử trong cây React.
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
vi.mock("@/server/session", () => ({
  requireAdminUser: async () => ({ user: { role: "admin" } }),
  requireSessionUser: async () => ({ user: { role: "admin" } }),
  requireAdmin: async () => ({ role: "admin" }),
}));
import { resetDb } from "@test/db";
import { getCompanySettings, updateCompanySettings } from "@/server/store/settings";
import { GET, PATCH } from "@/app/api/settings/company/route";
import { PATCH as employeePatch } from "@/app/api/employees/[id]/route";
import { createEmployee, getEmployeeById, listEmployees } from "@/server/store/employees";
import Company from "@/app/dashboard/settings/page";
import Staff from "@/app/dashboard/staff/page";
beforeEach(resetDb);
const company = () => render(Company),
  staff = () => render(Staff);
const save = () => find(company(), (e) => e.type === "button" && "disabled" in e.props).props;
const input = (value: string) => find(company(), (e) => e.type === "input" && e.props.value === value).props;
const set = (field: Element["props"], value: string) => field.onChange({ target: { value } });
const request = (data: unknown) => new Request("http://localhost", { method: "PATCH", body: JSON.stringify(data) });
async function mount(page: () => unknown) {
  page();
  let start!: () => Promise<void>;
  const timer = vi.spyOn(globalThis, "setTimeout").mockImplementationOnce(((fn: () => Promise<void>) => {
    start = fn;
    return 1;
  }) as unknown as typeof setTimeout);
  harness.effects[0]();
  timer.mockRestore();
  await start();
}
async function setup() {
  await updateCompanySettings({ name: "An", taxCode: "0100109106", phone: "0901111111" });
  vi.stubGlobal("fetch", async (_: string, init?: RequestInit) =>
    init?.method === "PATCH" ? PATCH(new Request("http://localhost", init)) : GET(),
  );
  await mount(company);
}
it("đổi điện thoại giữ mã số thuế mới", async () => {
  await setup();
  const a = await PATCH(request({ taxCode: "0300588569", expected: { taxCode: "0100109106" } }));
  expect(a.status).toBe(200);
  expect((await getCompanySettings()).taxCode).toBe("0300588569");
  set(input("0901111111"), "0902222222");
  await save().onClick();
  expect(await getCompanySettings()).toMatchObject({ phone: "0902222222", taxCode: "0300588569" });
});
it("giữ phần gõ tiếp trong lúc lưu", async () => {
  await setup();
  set(input("An"), "Mai");
  let release!: () => void;
  const gate = new Promise<void>((r) => (release = r));
  vi.stubGlobal("fetch", async (_: string, init?: RequestInit) => {
    if (init?.method === "PATCH") {
      await gate;
      return PATCH(new Request("http://localhost", init));
    }
    return GET();
  });
  const pending = save().onClick();
  expect(input("Mai").disabled).toBeFalsy();
  set(input("Mai"), "Lan");
  expect(input("Lan")).toBeTruthy();
  release();
  await pending;
  expect(input("Lan")).toBeTruthy();
  expect((await getCompanySettings()).name).toBe("Mai");
  await save().onClick();
  expect((await getCompanySettings()).name).toBe("Lan");
});
it("mất mạng vẫn cho lưu lại doanh nghiệp", async () => {
  await setup();
  set(input("An"), "Mai");
  vi.stubGlobal("fetch", async () => {
    throw Error("offline");
  });
  await save().onClick();
  expect(input("Mai")).toBeTruthy();
  expect(save().disabled).toBe(false);
  expect((await getCompanySettings()).name).toBe("An");
});
it("tải lại sau khi GET cài đặt trả 500", async () => {
  vi.stubGlobal("fetch", async () => Response.json({ message: "error" }, { status: 500 }));
  await mount(company);
  vi.stubGlobal("fetch", GET);
  await find(company(), (e) => e.props.children === "Thử lại").props.onClick();
  expect(input("ANSER")).toBeTruthy();
});
async function staffSetup() {
  const emp = await createEmployee({ name: "An", position: "Kho", phone: "0901111111" });
  const call = (body: unknown) => employeePatch(request(body), { params: Promise.resolve({ id: emp.id }) });
  vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
    if (init?.method === "PATCH") return call(JSON.parse(String(init.body)));
    if (init?.method === "DELETE") return Response.json({ message: "failed" }, { status: 500 });
    return Response.json(
      url === "/api/employees"
        ? { employees: await listEmployees() }
        : { users: [], warehouses: [], user: { id: "admin" } },
    );
  });
  await mount(staff);
  return { emp, call };
}
type PasswordResetAccount = {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  phone: string | null;
  role: "staff" | "admin";
  employeeId: string | null;
};
const accountForReset: PasswordResetAccount = {
  id: "staff-1",
  firstName: "Lan",
  lastName: "Nguyen",
  email: "lan@example.test",
  phone: null,
  role: "staff",
  employeeId: null,
};
const currentAdmin: PasswordResetAccount = {
  ...accountForReset,
  id: "admin",
  firstName: "Admin",
  email: "admin@example.test",
  role: "admin",
};
async function passwordResetSetup(
  accounts: PasswordResetAccount[] = [accountForReset],
  patchResponse = () => Response.json({ user: accounts[0] }),
) {
  const calls: Array<{ url: string; init?: RequestInit }> = [];
  vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
    if (init?.method === "PATCH") {
      calls.push({ url, init });
      return patchResponse();
    }
    if (url === "/api/employees") return Response.json({ employees: [] });
    if (url === "/api/users") return Response.json({ users: accounts });
    if (url === "/api/warehouses") return Response.json({ warehouses: [] });
    return Response.json({ user: { id: "admin" } });
  });
  await mount(staff);
  return calls;
}
const edit = () => find(staff(), (e) => e.props.title === "Sửa").props.onClick();
const submit = () => find(staff(), (e) => e.type === "form").props.onSubmit({ preventDefault() {} });
const openPasswordReset = () =>
  find(staff(), (e) => e.type === "button" && e.props.title === "Đặt lại mật khẩu").props.onClick();
const passwordInput = () => find(staff(), (e) => e.type === "input" && e.props.type === "password").props;
const submitPasswordReset = () => find(staff(), (e) => e.type === "form").props.onSubmit({ preventDefault() {} });
it("không gửi mật khẩu ngắn hơn 6 ký tự", async () => {
  const calls = await passwordResetSetup();
  openPasswordReset();
  set(passwordInput(), "12345");
  await submitPasswordReset();
  expect(calls).toHaveLength(0);
  expect(find(staff(), (e) => e.props.role === "alert").props.children).toBe("Mật khẩu phải có ít nhất 6 ký tự.");
});
it("đặt lại mật khẩu qua API rồi đóng form và báo thành công", async () => {
  const calls = await passwordResetSetup();
  openPasswordReset();
  expect(find(staff(), (e) => e.props.title === "Đặt lại mật khẩu").props.disabled).toBe(false);
  set(passwordInput(), "abc123");
  await submitPasswordReset();
  expect(calls).toHaveLength(1);
  expect(calls[0].url).toBe("/api/users/staff-1");
  expect(calls[0].init).toMatchObject({
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ newPassword: "abc123" }),
  });
  expect(() => find(staff(), (e) => e.type === "form")).toThrow();
  expect(find(staff(), (e) => e.props.role === "status").props.children).toBe("Đặt lại mật khẩu thành công.");
});
it("hiển thị lỗi API và giữ form mở khi không đặt lại được", async () => {
  await passwordResetSetup([accountForReset], () =>
    Response.json({ message: "Chỉ được đặt lại mật khẩu cho nhân viên." }, { status: 403 }),
  );
  openPasswordReset();
  set(passwordInput(), "abc123");
  await submitPasswordReset();
  expect(find(staff(), (e) => e.props.role === "alert").props.children).toBe(
    "Chỉ được đặt lại mật khẩu cho nhân viên.",
  );
  expect(find(staff(), (e) => e.type === "form")).toBeTruthy();
});
it("vô hiệu hoá nút đặt lại mật khẩu cho tài khoản đang đăng nhập", async () => {
  await passwordResetSetup([currentAdmin]);
  expect(find(staff(), (e) => e.type === "button" && e.props.title === "Đặt lại mật khẩu").props.disabled).toBe(true);
});
it("sửa chức vụ giữ số điện thoại mới", async () => {
  const { emp, call } = await staffSetup();
  edit();
  expect((await call({ phone: "0902222222", expected: { phone: "0901111111" } })).status).toBe(200);
  expect((await getEmployeeById(emp.id)).phone).toBe("0902222222");
  set(find(staff(), (e) => e.props.value === "Kho").props, "Thủ kho");
  await submit();
  expect(await getEmployeeById(emp.id)).toMatchObject({ position: "Thủ kho", phone: "0902222222" });
});
it("báo lỗi khi xoá nhân viên thất bại", async () => {
  const { emp } = await staffSetup();
  vi.stubGlobal("confirm", () => true);
  const alert = vi.fn();
  vi.stubGlobal("alert", alert);
  await find(staff(), (e) => e.props.title === "Xoá").props.onClick();
  expect(await getEmployeeById(emp.id)).toBeTruthy();
  expect(alert).not.toHaveBeenCalled();
  expect(find(staff(), (e) => e.props.role === "alert").props.children).toBe("failed");
  expect(find(staff(), (e) => e.props.title === "Xoá")).toBeTruthy();
});
function closeEmployee() {
  find(staff(), (e) => e.type === "button" && String(e.props.className).startsWith("rounded-lg p-1 ")).props.onClick();
  expect(() => find(staff(), (e) => e.type === "form")).toThrow();
}
it("mở lại form sau lỗi mạng vẫn lưu được", async () => {
  await staffSetup();
  edit();
  vi.stubGlobal("fetch", async () => {
    throw Error("offline");
  });
  await submit();
  expect(find(staff(), (e) => e.props.value === "An" && e.type === "input").props.disabled).toBe(false);
  closeEmployee();
  edit();
  expect(find(staff(), (e) => e.type === "button" && e.props.children === "Lưu thay đổi").props.disabled).toBe(false);
});
it("lỗi tải nhân viên có nút thử lại", async () => {
  await createEmployee({ name: "An" });
  vi.stubGlobal("fetch", async (url: string) =>
    url === "/api/employees" ? Response.json({ message: "failed" }, { status: 500 }) : Response.json({}),
  );
  await mount(staff);
  expect((await listEmployees()).length).toBe(1);
  expect(find(staff(), (e) => e.props.children === "Thử lại")).toBeTruthy();
  expect(() => find(staff(), (e) => String(e.props.children).includes("Chưa có nhân viên"))).toThrow();
});
it("phản hồi muộn không đóng form mới", async () => {
  await staffSetup();
  edit();
  const original = fetch;
  let release!: () => void;
  const gate = new Promise<void>((r) => (release = r));
  vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
    if (init?.method === "PATCH") await gate;
    return original(url, init);
  });
  set(find(staff(), (e) => e.props.value === "Kho").props, "Thủ kho");
  const pending = submit();
  closeEmployee();
  find(
    staff(),
    (e) => e.type === "button" && JSON.stringify(e.props.children).includes("Thêm nhân viên"),
  ).props.onClick();
  const name = () => find(staff(), (e) => e.type === "input" && e.props.required).props;
  set(name(), "Bình");
  expect(name().value).toBe("Bình");
  release();
  await pending;
  expect(name().value).toBe("Bình");
});
it("hai lần sửa cùng trường công ty chỉ ghi một lần", async () => {
  await setup();
  const responses = await Promise.all(["Mai", "Lan"].map((name) => PATCH(request({ name, expected: { name: "An" } }))));
  expect(responses.map((r) => r.status).sort()).toEqual([200, 409]);
  expect((await PATCH(request({ name: "Khác" }))).status).toBe(400);
});
it("không ghi một phần khi điện thoại nhân viên đã đổi", async () => {
  const { emp, call } = await staffSetup();
  expect((await call({ phone: null })).status).toBe(400);
  expect((await call({ position: "Mới", phone: null, expected: { position: "Kho", phone: "cũ" } })).status).toBe(409);
  expect(await getEmployeeById(emp.id)).toEqual(emp);
});
it("đối chiếu ngày vào làm và xoá điện thoại", async () => {
  const { call } = await staffSetup();
  expect((await call({ hireDate: "2024-01-01", expected: { hireDate: null } })).status).toBe(200);
  expect(
    (
      await call({
        hireDate: null,
        phone: null,
        expected: { hireDate: "2024-01-01T00:00:00.000Z", phone: "0901111111" },
      })
    ).status,
  ).toBe(200);
  expect((await listEmployees())[0]).toMatchObject({ phone: null, hireDate: null });
});

it("hai yêu cầu sửa cùng số điện thoại nhân viên chỉ một yêu cầu thành công", async () => {
  const { call } = await staffSetup();
  const res = await Promise.all(
    ["0902222222", "0903333333"].map((phone) => call({ phone, expected: { phone: "0901111111" } })),
  );
  expect(res.map((r) => r.status).sort()).toEqual([200, 409]);
});
it("giữ nguyên các trường khác khi xoá điện thoại công ty", async () => {
  await setup();
  set(input("0901111111"), "");
  await save().onClick();
  expect(await getCompanySettings()).toMatchObject({ name: "An", phone: null, taxCode: "0100109106" });
});
it("từ chối dữ liệu đối chiếu thiếu trường trước khi cập nhật", async () => {
  await setup();
  expect((await PATCH(request({ name: "Mai", phone: null, expected: { name: "An" } }))).status).toBe(400);
  expect(await getCompanySettings()).toMatchObject({ name: "An", phone: "0901111111" });
});

async function picker(names: string[]) {
  for (const [i, name] of names.entries())
    await createEmployee({ name, phone: "090000000" + i, position: i ? "Kho" : "Bán hàng" });
  vi.stubGlobal("fetch", async (url: string) =>
    Response.json(
      url === "/api/employees"
        ? { employees: await listEmployees() }
        : { users: [], warehouses: [], user: { id: "admin" } },
    ),
  );
  await mount(staff);
  find(staff(), (e) => e.type === "button" && String(e.props.children).includes("Thêm tài khoản")).props.onClick();
  const opts = React.Children.toArray(
    find(staff(), (e) => e.type === "select" && e.props.value === "").props.children,
  ) as Element[];
  const rows = opts.filter((e) => e.props.value);
  expect(rows).toHaveLength(2);
  expect(new Set(rows.map((e) => e.props.value)).size).toBe(2);
  return rows.map((e) => String(e.props.children));
}
it("giữ nguyên tên khi không trùng", async () => expect(new Set(await picker(["Mai", "An"])).size).toBe(2));
it("phân biệt hai nhân viên khi liên kết tài khoản", async () => {
  const labels = await picker(["Lê Mai", "Lê Mai"]);
  expect(labels).toEqual(expect.arrayContaining(["Lê Mai · Kho · 0900000001", "Lê Mai · Bán hàng · 0900000000"]));
  expect(new Set(labels).size).toBe(2);
});
