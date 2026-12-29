import { it, vi, expect, beforeEach } from "vitest";
vi.mock("@/server/db/client", () => import("@test/db"));
const actor = vi.hoisted(() => ({ employeeId: "", role: "admin" }));
vi.mock("@/server/session", () => ({
  requireAdmin: async () => actor,
  requireSessionUser: async () => ({ user: actor }),
  requireAdminUser: async () => ({ user: actor }),
}));
import { db, resetDb } from "@test/db";
import { users } from "@/server/db/schema";
import * as employees from "@/server/store/employees";
import * as store from "@/server/store/users";
import { afterEach } from "vitest";
afterEach(() => {
  vi.restoreAllMocks();
});
import { POST as account } from "@/app/api/users/route";
import { DELETE as remove } from "@/app/api/employees/[id]/route";
beforeEach(async () => {
  actor.employeeId = "";
  await resetDb();
});
const req = (body: unknown) => new Request("http://localhost/api/test", { method: "POST", body: JSON.stringify(body) });
const add = (email: string, employeeId?: string) =>
  account(req({ firstName: "Mai", lastName: "Le", email, employeeId, password: "test-only-18", role: "staff" }));
it("email trùng khi tạo lần lượt", async () => {
  expect((await add("Mai@example.test")).status).toBe(201);
  expect((await add("mai@example.test")).status).toBe(409);
});
it("hai admin đăng ký cùng email đồng thời", async () => {
  const responses = await Promise.all([add("Mai@example.test"), add("mai@example.test")]);
  expect(responses.map((r) => r.status).sort()).toEqual([201, 409]);
  expect(await db.select().from(users)).toHaveLength(1);
});
const del = (id: string) =>
  remove(new Request("http://localhost/api/employees/" + id, { method: "DELETE" }), {
    params: Promise.resolve({ id }),
  });
it("hồ sơ đã bị xoá trước khi gửi", async () => {
  const emp = await employees.createEmployee({ name: "Mai" });
  await del(emp.id);
  expect((await add("mai@example.test", emp.id)).status).toBe(400);
  expect(await db.select().from(users)).toHaveLength(0);
});
it("hồ sơ bị xoá giữa lúc kiểm tra và ghi", async () => {
  const emp = await employees.createEmployee({ name: "Mai" });

  const lookup = employees.getEmployeeById;
  vi.spyOn(employees, "getEmployeeById").mockImplementationOnce(async (id) => {
    const current = await lookup(id);
    expect((await del(id)).status).toBe(204);
    return current;
  });
  const response = await add("mai@example.test", emp.id);
  expect(response.status).toBe(409);
  expect((await response.json()).message).toContain("chọn lại");
  expect(await db.select().from(users)).toHaveLength(0);
});
it("không đổi lỗi ràng buộc khác thành lỗi email", async () => {
  const error = Object.assign(new Error("other"), { code: "23505", constraint: "other" });
  vi.spyOn(store, "createUser").mockRejectedValueOnce(error);
  await expect(add("mai@example.test")).rejects.toBe(error);
});
