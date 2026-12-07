import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { importEinvoice, matchEinvoice } from "@/server/brain";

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

describe("hoá đơn XML", () => {
  it("tải tệp kèm mã số thuế công ty tới /tools/einvoice-import", async () => {
    await importEinvoice(new File(["<HDon/>"], "hd.xml"), "0990002918");
    expect(goi().url).toBe("http://brain.test/tools/einvoice-import");
    const form = goi().init.body as FormData;
    expect(form.get("company_tax_id")).toBe("0990002918");
    expect((form.get("file") as File).name).toBe("hd.xml");
  });

  it("gửi dòng cần khớp tới /tools/einvoice-match", async () => {
    await matchEinvoice({ direction: "mua", lines: [], products: [] } as never);
    expect(goi().url).toBe("http://brain.test/tools/einvoice-match");
    expect(JSON.parse(String(goi().init.body))).toEqual({ direction: "mua", lines: [], products: [] });
  });
});
