import { beforeEach, it, vi, expect } from "vitest";
vi.mock("@/server/db/client", () => import("@test/db"));
vi.mock("@/server/session", () => ({ requireAdminUser: async () => ({ user: { role: "admin" } }) }));
import { db, resetDb } from "@test/db";
import { warehouses } from "@/server/db/schema";
import { POST } from "@/app/api/warehouses/route";
beforeEach(resetDb);
const send = (name: unknown) =>
  POST(new Request("http://localhost", { method: "POST", body: JSON.stringify({ name }) }));
it.each(["   ", "\u200b", "\u200d\ufeff", 123])("từ chối tên kho %s", async (name) => {
  expect((await send(name)).status).toBe(400);
  expect(await db.select().from(warehouses)).toHaveLength(0);
});
it("đối chiếu với tên cũ chưa chuẩn hoá", async () => {
  await db.insert(warehouses).values({ name: " Kho DẦU ".normalize("NFD") });
  expect((await send("Kho D\u200bẦU")).status).toBe(409);
});
it("hai yêu cầu tương đương chỉ tạo một kho, vẫn phân biệt dấu", async () => {
  const result = await Promise.all([send(" Kho DẦU ".normalize("NFD")), send("Kho D\u200bẦU")]);
  expect(result.map((x) => x.status).sort()).toEqual([201, 409]);
  expect(await db.select().from(warehouses)).toMatchObject([{ name: "Kho DẦU" }]);
  expect((await send("Kho DAU")).status).toBe(201);
});
