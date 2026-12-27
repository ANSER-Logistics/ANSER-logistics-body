import { beforeEach, expect, it, vi } from "vitest";
import bcrypt from "bcryptjs";
const sessions = await vi.hoisted(async () => {
  const { AsyncLocalStorage } = await import("node:async_hooks");
  return new AsyncLocalStorage<Map<string, string>>();
});
const jar = vi.hoisted(() => {
  vi.stubEnv("JWT_SECRET", "test-only");
  return new Map<string, string>();
});
vi.mock("@/server/db/client", () => import("@test/db"));
vi.mock("next/headers", () => ({
  cookies: async () => {
    const store = sessions.getStore() ?? jar;
    return {
      get: (name: string) => (store.has(name) ? { name, value: store.get(name) } : undefined),
      set: (name: string, value: string) => store.set(name, value),
    };
  },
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
it("hai tab đổi cùng mật khẩu chỉ ghi và cấp phiên cho một tab", async () => {
  const { u, token } = await login("staff");
  const tabs = ["first", "second"].map((name) => ({
    name,
    cookies: new Map([[COOKIE_NAME, token]]),
    newPassword: name + "-password",
  }));
  const results = await Promise.all(
    tabs.map(({ name, cookies, newPassword }) =>
      sessions.run(cookies, () =>
        profile(
          req({ currentPassword: "old-test-password", newPassword, firstName: name, expected: { firstName: "A" } }),
        ),
      ),
    ),
  );
  expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
  const winner = tabs[results.findIndex((r) => r.status === 200)];
  const loser = tabs[results.findIndex((r) => r.status === 409)];
  const saved = await findUserById(u.id);
  expect(saved?.firstName).toBe(winner.name);
  expect(await bcrypt.compare(winner.newPassword, saved!.passwordHash)).toBe(true);
  expect(loser.cookies.get(COOKIE_NAME)).toBe(token);
  expect((await sessions.run(winner.cookies, me)).status).toBe(200);
  expect((await sessions.run(loser.cookies, me)).status).toBe(401);
});

// PGlite dùng một kết nối và tuần tự hoá transaction. Cần nhiều kết nối PostgreSQL để kiểm tra LOCK TABLE.
it("hai admin dùng phiên riêng hạ quyền nhau vẫn còn một admin", async () => {
  const { u: a, token: tokenA } = await login("admin", "a@test.invalid");
  const { u: b, token: tokenB } = await login("admin", "b@test.invalid");
  const res = await Promise.all([
    sessions.run(new Map([[COOKIE_NAME, tokenB]]), () => editRole(req({ role: "staff" }), ctx(a.id))),
    sessions.run(new Map([[COOKIE_NAME, tokenA]]), () => editRole(req({ role: "staff" }), ctx(b.id))),
  ]);
  expect(res.map((r) => r.status).sort()).toEqual([200, 400]);
  expect(await countAdmins()).toBe(1);
});
it("xoá và hạ quyền đồng thời vẫn giữ admin cuối", async () => {
  const { u: a, token: tokenA } = await login("admin", "a@test.invalid");
  const { u: b, token: tokenB } = await login("admin", "b@test.invalid");
  const res = await Promise.all([
    sessions.run(new Map([[COOKIE_NAME, tokenB]]), () => remove(req({}), ctx(a.id))),
    sessions.run(new Map([[COOKIE_NAME, tokenA]]), () => editRole(req({ role: "staff" }), ctx(b.id))),
  ]);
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
    (
      await profile(
        req({
          currentPassword: "old-test-password",
          newPassword: "new-test-password",
          firstName: " ",
          expected: { firstName: "A" },
        }),
      )
    ).status,
  ).toBe(400);
  expect(await bcrypt.compare("old-test-password", (await findUserById(u.id))!.passwordHash)).toBe(true);
});
it.todo("BUG: logout thu hồi token đã sao chép ở server khi migration phiên được điều phối");

import { profileDelta } from "@/lib/profileDelta";
it("sửa điện thoại từ tab cũ giữ tên mới và không thể ghi đè cùng trường", async () => {
  const { u } = await login("staff");
  const edit = (changes: Partial<Pick<typeof u, "firstName" | "lastName" | "phone">>) =>
    profile(req(profileDelta(u, { ...u, ...changes })));
  expect((await edit({ firstName: "Lan" })).status).toBe(200);
  expect((await edit({ phone: "0900000001" })).status).toBe(200);
  expect((await edit({ firstName: "Mai", lastName: "Mới" })).status).toBe(409);
  expect((await edit({ phone: "0900000002" })).status).toBe(409);
  expect(await findUserById(u.id)).toMatchObject({ firstName: "Lan", lastName: "B", phone: "0900000001" });
  expect((await profile(req({ phone: null, expected: { phone: "0900000001" } }))).status).toBe(200);
  expect((await findUserById(u.id))?.phone).toBeNull();
});
it("từ chối thiếu dữ liệu đối chiếu và cho phép đổi cùng trường đúng một lần", async () => {
  const { u } = await login("staff");
  expect((await profile(req({ firstName: "Lan" }))).status).toBe(400);
  const results = await Promise.all(
    ["Lan", "Mai"].map((firstName) => profile(req({ firstName, expected: { firstName: u.firstName } }))),
  );
  expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
});
it.each([0, 4, 10])("giới hạn sau 10 lượt, trong đó %i lượt sai", async (failures) => {
  const email = "quota" + failures + "@test.invalid";
  await login("staff", email);
  const send = (ok: boolean) => signIn(req({ email, password: ok ? "old-test-password" : "wrong" }));
  const clock = vi.spyOn(Date, "now").mockReturnValue(Date.now());
  try {
    for (let i = 0; i < 10; i++) expect((await send(i >= failures)).status).toBe(i >= failures ? 200 : 401);
    const start = Date.now();
    clock.mockReturnValue(start + 880000);
    const res = await send(true);
    expect(res.status).toBe(429);
    expect(res.headers.get("Retry-After")).toBe("20");
    const { message } = await res.json();
    expect(message).toContain("20 giây");
    expect(message.includes("sai")).toBe(failures === 10);
    clock.mockReturnValue(start + 900000);
    expect((await send(true)).status).toBe(200);
  } finally {
    clock.mockRestore();
  }
});
