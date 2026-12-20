import { beforeEach, expect, it, vi } from "vitest";
import bcrypt from "bcryptjs";
const jar = vi.hoisted(() => {
  vi.stubEnv("JWT_SECRET", "test-only");
  return new Map<string, string>();
});
vi.mock("@/server/db/client", () => import("@test/db"));
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (jar.has(name) ? { name, value: jar.get(name) } : undefined),
    set: (name: string, value: string) => jar.set(name, value),
  }),
}));
import { resetDb } from "@test/db";
import { COOKIE_NAME, signToken } from "@/server/auth";
import DashboardPage from "@/app/dashboard/page";
import { POST as signIn } from "@/app/api/auth/login/route";
import { GET as me, PATCH as profile } from "@/app/api/auth/me/route";
import { PATCH as editRole, DELETE as remove } from "@/app/api/users/[id]/route";
import { POST as createAccount } from "@/app/api/users/route";
import { createUser, deleteUser, findUserById, countAdmins } from "@/server/store/users";
beforeEach(async () => {
  jar.clear();
  await resetDb();
});
const req = (body: unknown) => new Request("http://localhost", { method: "PATCH", body: JSON.stringify(body) });
const ctx = (id: string) => ({ params: Promise.resolve({ id }) });
async function login(role: "admin" | "staff", email = role + "@test.invalid") {
  const u = await createUser({
    firstName: "A",
    lastName: "B",
    email,
    passwordHash: await bcrypt.hash("old-test-password", 4),
    role,
  });
  const token = signToken(u.id, u.passwordHash);
  jar.set(COOKIE_NAME, token);
  return { u, token };
}
it("tài khoản đã xoá bị chuyển về login trước khi trang Tổng quan đọc DB", async () => {
  const { u } = await login("staff");
  await deleteUser(u.id);
  expect((await me()).status).toBe(401);
  await expect(DashboardPage()).rejects.toThrow("NEXT_REDIRECT");
});
it("đổi mật khẩu thu hồi token cũ và cấp phiên mới cho người đang đổi", async () => {
  const { u, token } = await login("staff");
  expect((await profile(req({ currentPassword: "old-test-password", newPassword: "new-test-password" }))).status).toBe(
    200,
  );
  expect(await bcrypt.compare("new-test-password", (await findUserById(u.id))!.passwordHash)).toBe(true);
  expect(jar.get(COOKIE_NAME)).not.toBe(token);
  expect((await me()).status).toBe(200);
  jar.set(COOKIE_NAME, token);
  expect((await me()).status).toBe(401);
});
it("admin đặt lại mật khẩu khiến phiên cũ của nhân viên hết hiệu lực", async () => {
  const { u } = await login("staff");
  const authenticate = (password: string) =>
    signIn(
      new Request("http://localhost/api/auth/login", {
        method: "POST",
        body: JSON.stringify({ email: u.email, password }),
      }),
    );
  expect((await authenticate("old-test-password")).status).toBe(200);
  const previousToken = jar.get(COOKIE_NAME)!;
  expect((await me()).status).toBe(200);

  await login("admin");
  expect((await editRole(req({ newPassword: "new-test-password" }), ctx(u.id))).status).toBe(200);
  jar.set(COOKIE_NAME, previousToken);
  expect((await me()).status).toBe(401);
  expect((await authenticate("old-test-password")).status).toBe(401);
  expect((await authenticate("new-test-password")).status).toBe(200);
  expect((await me()).status).toBe(200);
});
it("đặt lại hash qua store cũng thu hồi token đã cấp trước", async () => {
  const { u } = await login("staff");
  const { updateUser } = await import("@/server/store/users");
  await updateUser(u.id, { passwordHash: await bcrypt.hash("reset-password", 4) });
  expect((await me()).status).toBe(401);
});
it("hai PATCH đồng thời không hạ quyền hết admin", async () => {
  const { u: a } = await login("admin", "a@test.invalid");
  const { u: b } = await login("admin", "b@test.invalid");
  const res = await Promise.all([
    editRole(req({ role: "staff" }), ctx(a.id)),
    editRole(req({ role: "staff" }), ctx(b.id)),
  ]);
  expect(res.map((r) => r.status).sort()).toEqual([200, 400]);
  expect(await countAdmins()).toBe(1);
});
it("xoá và hạ quyền đồng thời vẫn giữ admin cuối", async () => {
  const { u: a } = await login("admin", "a@test.invalid");
  const { u: b } = await login("admin", "b@test.invalid");
  const res = await Promise.all([remove(req({}), ctx(a.id)), editRole(req({ role: "staff" }), ctx(b.id))]);
  expect(res.map((r) => r.status).filter((s) => s === 400)).toHaveLength(1);
  expect(await countAdmins()).toBe(1);
});
it.each(["a".repeat(73), "ế".repeat(25)])("từ chối mật khẩu dài trên 72 byte khi tạo và đổi", async (password) => {
  await login("admin");
  const created = await createAccount(req({ firstName: "A", lastName: "B", email: "long@test.invalid", password }));
  expect(created.status).toBe(400);
  const changed = await profile(req({ currentPassword: "old-test-password", newPassword: password }));
  expect(changed.status).toBe(400);
});
it("body hồ sơ sai không thay đổi mật khẩu", async () => {
  const { u } = await login("staff");
  expect(
    (await profile(req({ currentPassword: "old-test-password", newPassword: "new-test-password", firstName: " " })))
      .status,
  ).toBe(400);
  expect(await bcrypt.compare("old-test-password", (await findUserById(u.id))!.passwordHash)).toBe(true);
});
it.todo("BUG: logout thu hồi token đã sao chép ở server khi migration phiên được điều phối");
