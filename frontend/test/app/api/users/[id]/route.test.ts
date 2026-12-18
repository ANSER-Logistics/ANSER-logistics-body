import bcrypt from "bcryptjs";
import { beforeEach, expect, it, vi } from "vitest";
import { PATCH } from "@/app/api/users/[id]/route";
import { requireAdmin } from "@/server/session";
import { createUser, findUserById, toPublicUser, type User } from "@/server/store/users";
import { resetDb } from "@test/db";

vi.mock("@/server/session", () => ({ requireAdmin: vi.fn() }));
vi.mock("@/server/db/client", () => import("@test/db"));

let admin: User;
let staff: User;

beforeEach(resetDb);
beforeEach(async () => {
  const data = { firstName: "Test", lastName: "User", passwordHash: await bcrypt.hash("old-pass", 4) };
  admin = await createUser({ ...data, email: "admin@example.test", role: "admin" });
  staff = await createUser({ ...data, email: "staff@example.test" });
  vi.mocked(requireAdmin).mockResolvedValue(admin);
});

function patch(id: string, body: unknown) {
  const request = new Request("http://localhost/api/users/" + id, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  return PATCH(request, { params: Promise.resolve({ id }) });
}

async function expectError(response: Response, status: number) {
  expect(response.status).toBe(status);
  expect(await response.json()).toEqual({ message: expect.stringMatching(/\S/) });
}

it("đặt mật khẩu đúng 6 ký tự và chỉ trả thông tin công khai", async () => {
  const response = await patch(staff.id, { newPassword: "abc123" });
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ user: JSON.parse(JSON.stringify(toPublicUser(staff))) });
  const saved = await findUserById(staff.id);
  expect(await bcrypt.compare("abc123", saved!.passwordHash)).toBe(true);
  expect(bcrypt.getRounds(saved!.passwordHash)).toBe(10);
  expect(await bcrypt.compare("old-pass", saved!.passwordHash)).toBe(false);
});

it.each(["12345", "", null, 123456])("từ chối mật khẩu không hợp lệ %j", async (newPassword) => {
  await expectError(await patch(staff.id, { newPassword }), 400);
  expect(await findUserById(staff.id)).toEqual(staff);
});

it("chặn admin tự đặt lại mật khẩu", async () => {
  await expectError(await patch(admin.id, { newPassword: "abc123" }), 400);
  expect(await findUserById(admin.id)).toEqual(admin);
});

it("từ chối người gọi thiếu quyền admin", async () => {
  vi.mocked(requireAdmin).mockResolvedValue(undefined);
  await expectError(await patch(staff.id, { newPassword: "abc123" }), 403);
  expect(await findUserById(staff.id)).toEqual(staff);
});

it("trả 404 khi tài khoản không tồn tại", async () => {
  await expectError(await patch(crypto.randomUUID(), { newPassword: "abc123" }), 404);
});

it("giữ mật khẩu khi chỉ gửi role", async () => {
  const response = await patch(staff.id, { role: "staff" });
  expect(response.status).toBe(200);
  expect(await findUserById(staff.id)).toEqual(staff);
});

it("không đổi mật khẩu khi role không hợp lệ", async () => {
  await expectError(await patch(staff.id, { role: "admin", newPassword: "abc123" }), 400);
  expect(await findUserById(staff.id)).toEqual(staff);
});

it("giữ quyền admin cuối cùng", async () => {
  await expectError(await patch(admin.id, { role: "staff" }), 400);
  expect(await findUserById(admin.id)).toEqual(admin);
});
