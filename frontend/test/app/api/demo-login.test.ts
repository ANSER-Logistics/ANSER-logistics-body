import { afterEach, expect, it, vi } from "vitest";
import { resetDb } from "@test/db";
import { DEMO_ACCOUNT, seedDemoUser } from "@/server/store/users";
import { POST } from "@/app/api/auth/login/route";
import { getSessionUser } from "@/server/session";
import LoginPage from "@/app/login/page";

vi.mock("@/server/db/client", () => import("@test/db"));
const jar = vi.hoisted(() => new Map<string, string>());
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => ({ value: jar.get(name) }),
    set: (name: string, value: string) => jar.set(name, value),
  }),
}));
afterEach(() => {
  vi.unstubAllEnvs();
  jar.clear();
});

it.each([undefined, "false", "1"])("không gửi thông tin mẫu khi cờ là %s", (flag) => {
  vi.stubEnv("ENABLE_STARTUP_SEED", flag);
  expect(LoginPage().props.demo).toBeNull();
});

it("chặn đăng nhập và phiên cũ dù tài khoản mẫu vẫn còn trong database", async () => {
  vi.stubEnv("JWT_SECRET", "test-only");
  await resetDb();
  vi.stubEnv("ENABLE_STARTUP_SEED", "true");
  await seedDemoUser();
  const login = () =>
    POST(new Request("http://localhost/api/auth/login", { method: "POST", body: JSON.stringify(DEMO_ACCOUNT) }));
  expect(LoginPage().props.demo).toMatchObject({ email: DEMO_ACCOUNT.email, password: DEMO_ACCOUNT.password });
  expect((await login()).status).toBe(200);
  expect((await getSessionUser())?.role).toBe("admin");
  vi.stubEnv("ENABLE_STARTUP_SEED", "false");
  expect(await getSessionUser()).toBeUndefined();
  expect((await login()).status).toBe(401);
});
