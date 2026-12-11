import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getObligations } from "@/server/brain";

const fetchMock = vi.fn<typeof fetch>();
const goi = () => {
  const [url, init] = fetchMock.mock.calls[0];
  return { url: String(url), init: init ?? {} };
};

beforeEach(() => {
  vi.stubGlobal("fetch", fetchMock);
  vi.stubEnv("BRAIN_URL", "http://brain.test");
  vi.stubEnv("BRAIN_API_TOKEN", "tok-123");
  fetchMock.mockImplementation(async () => new Response(JSON.stringify({ ok: true }), { status: 200 }));
});

afterEach(() => {
  fetchMock.mockReset();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("getObligations", () => {
  it("gửi hồ sơ và số ngày tới /tools/obligations-upcoming", async () => {
    await getObligations({ ky_khai_thue: "quy" } as never, 60);
    expect(goi().url).toBe("http://brain.test/tools/obligations-upcoming");
    expect(JSON.parse(String(goi().init.body))).toEqual({ ho_so: { ky_khai_thue: "quy" }, so_ngay: 60 });
  });
});
