import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getLegalUpdates } from "@/server/brain";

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

describe("getLegalUpdates", () => {
  it("gửi cờ làm mới tới /tools/legal-updates", async () => {
    await getLegalUpdates(true);
    expect(goi().url).toBe("http://brain.test/tools/legal-updates");
    expect(JSON.parse(String(goi().init.body))).toEqual({ lam_moi: true });
  });
});
