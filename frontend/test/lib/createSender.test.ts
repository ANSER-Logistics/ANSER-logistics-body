import { expect, it, vi, afterEach } from "vitest";
import { createSender } from "@/lib/createSender";
afterEach(() => vi.unstubAllGlobals());
it("mất phản hồi giữ mã, lưu thành công hoặc thay nội dung tạo mã mới", async () => {
  const mock = vi
    .fn<typeof fetch>()
    .mockRejectedValueOnce(new Error("offline"))
    .mockResolvedValueOnce(new Response(null, { status: 503 }))
    .mockResolvedValue(new Response(null, { status: 201 }));
  vi.stubGlobal("fetch", mock);
  const send = createSender();
  const post = (body = "a") => send("/sale", { method: "POST", body });
  await expect(post()).rejects.toThrow("offline");
  await post();
  await post();
  await post();
  mock.mockRejectedValueOnce(new Error("offline"));
  await expect(post()).rejects.toThrow("offline");
  await post("b");
  const keys = mock.mock.calls.map(([, init]) => new Headers(init?.headers).get("Idempotency-Key"));
  expect(keys[0]).toBeTruthy();
  expect(keys.slice(0, 3)).toEqual([keys[0], keys[0], keys[0]]);
  expect(new Set(keys.slice(2)).size).toBe(4);
});
it("chỉ xác nhận bản ghi trùng khi server trả đúng dấu hiệu, rồi cấp mã cho lần bán tiếp", async () => {
  const mock = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(new Response(null, { status: 409 }))
    .mockResolvedValueOnce(new Response(null, { status: 409, headers: { "Idempotency-Replayed": "true" } }))
    .mockResolvedValue(new Response(null, { status: 201 }));
  vi.stubGlobal("fetch", mock);
  const send = createSender();
  const post = () => send("/sale", { method: "POST", body: "same" });
  expect((await post()).recorded).toBe(false);
  expect((await post()).recorded).toBe(true);
  expect((await post()).recorded).toBe(true);
  const keys = mock.mock.calls.map(([, init]) => new Headers(init?.headers).get("Idempotency-Key"));
  expect(keys[0]).toBe(keys[1]);
  expect(keys[2]).not.toBe(keys[1]);
});
it("vẫn cấp mã khi trình duyệt trong mạng nội bộ thiếu randomUUID", async () => {
  vi.stubGlobal("crypto", { getRandomValues: crypto.getRandomValues.bind(crypto) });
  const mock = vi.fn<typeof fetch>().mockResolvedValue(new Response(null, { status: 201 }));
  vi.stubGlobal("fetch", mock);
  await createSender()("/sale", { method: "POST", body: "a" });
  expect(new Headers(mock.mock.calls[0][1]?.headers).get("Idempotency-Key")).toMatch(
    /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/,
  );
});
