import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/server/db/client", () => import("@test/db"));

import { resetDb } from "@test/db";
import { docMaSoThue } from "@/server/maSoThueDauVao";
import { createCustomer } from "@/server/store/customers";

beforeEach(resetDb);

describe("docMaSoThue", () => {
  it("để trống thì lưu null, không phải chuỗi rỗng", async () => {
    expect(await docMaSoThue(undefined)).toEqual({ luu: null });
    expect(await docMaSoThue("  ")).toEqual({ luu: null });
  });

  it("kiểu lạ hoặc sai số kiểm tra thì từ chối", async () => {
    expect((await docMaSoThue(123)).loi).toBe("Mã số thuế phải là chuỗi ký tự.");
    expect((await docMaSoThue("0990002910")).loi).toBeTruthy();
  });

  it("mã đúng được chuẩn hoá; trùng khách khác chỉ cảnh báo, sửa chính khách đó thì không", async () => {
    const khach = await createCustomer({ name: "Công ty Mẫu A", taxCode: "0990002918" });
    const kq = await docMaSoThue("0990 002 918");
    expect(kq.luu).toBe("0990002918");
    expect(kq.canhBao).toContain("Công ty Mẫu A");
    expect((await docMaSoThue("0990002918", khach.id)).canhBao).toBeUndefined();
  });
});
