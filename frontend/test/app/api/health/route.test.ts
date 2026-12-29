import { afterEach, expect, it, vi } from "vitest";
import { GET } from "@/app/api/health/route";

const execute = vi.hoisted(() => vi.fn());
vi.mock("@/server/db/client", () => ({ db: { execute } }));

afterEach(() => {
  vi.useRealTimers();
  vi.resetAllMocks();
});

it("cho phép kiểm tra không cần phiên đăng nhập", async () => {
  execute.mockResolvedValueOnce([]);
  const response = await GET();
  expect(execute).toHaveBeenCalledOnce();
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ status: "ok" });
});

it("ẩn chi tiết khi mất kết nối", async () => {
  execute.mockRejectedValueOnce(new Error("private connection details"));
  const response = await GET();
  expect(response.status).toBe(503);
  expect(await response.json()).toEqual({ status: "unavailable" });
});

it("trả 503 khi database không phản hồi", async () => {
  vi.useFakeTimers();
  execute.mockReturnValueOnce(new Promise(() => {}));
  const pending = GET();
  await vi.advanceTimersByTimeAsync(10000);
  const response = await pending;
  expect(response.status).toBe(503);
  expect(await response.json()).toEqual({ status: "unavailable" });
});
