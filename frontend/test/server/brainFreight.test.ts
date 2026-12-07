import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { compareFreightRates, importFreightRates } from "@/server/brain";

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

describe("bảng giá nhà xe", () => {
  it("tải bảng giá, bỏ qua tuỳ chọn trống", async () => {
    await importFreightRates(new File(["x"], "gia.xlsx"), { carrier: "Nhà xe A", sheet: "" });
    expect(goi().url).toBe("http://brain.test/tools/freight-rates-import");
    const form = goi().init.body as FormData;
    expect(form.get("carrier")).toBe("Nhà xe A");
    expect(form.has("sheet")).toBe(false);
  });

  it("gửi câu so giá tới /tools/freight-rates-compare", async () => {
    await compareFreightRates({ tuyen: "HN - HP" } as never);
    expect(goi().url).toBe("http://brain.test/tools/freight-rates-compare");
    expect(JSON.parse(String(goi().init.body))).toEqual({ tuyen: "HN - HP" });
  });
});
