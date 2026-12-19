import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/server/db/client", () => import("@test/db"));

import { resetDb } from "@test/db";
import {
  SupplierCodeTakenError,
  countSupplierTransactions,
  createSupplier,
  deleteSupplier,
  getSupplierById,
  listSuppliers,
  updateSupplier,
} from "@/server/store/suppliers";

beforeEach(resetDb);

const input = (overrides: Partial<{ code: string | null; name: string; taxCode: string | null }> = {}) => ({
  code: "NCC001",
  name: "Nhà cung cấp An",
  taxCode: "0101234567",
  phone: "0901234567",
  email: "ncc@example.com",
  address: "Hà Nội",
  openingDebt: -500_000,
  note: null,
  ...overrides,
});

describe("suppliers store", () => {
  it("tạo, đọc, sửa và xoá nhà cung cấp", async () => {
    const created = await createSupplier(input());
    expect(created).toMatchObject({ code: "NCC001", name: "Nhà cung cấp An", openingDebt: -500_000 });

    expect(await getSupplierById(created.id)).toMatchObject({ code: "NCC001" });

    const updated = await updateSupplier(created.id, { code: null, phone: null, openingDebt: 0 });
    expect(updated).toMatchObject({ code: null, phone: null, openingDebt: 0 });

    await deleteSupplier(created.id);
    expect(await getSupplierById(created.id)).toBeUndefined();
  });

  it("trùng mã không phân biệt hoa thường trả SupplierCodeTakenError", async () => {
    await createSupplier(input({ code: "NCC001" }));
    await expect(createSupplier(input({ code: "ncc001", name: "Nhà cung cấp khác" }))).rejects.toBeInstanceOf(
      SupplierCodeTakenError,
    );
  });

  it("update trùng mã cũng báo lỗi rõ ràng", async () => {
    await createSupplier(input({ code: "NCC001" }));
    const second = await createSupplier(input({ code: "NCC002", name: "Nhà cung cấp B" }));

    await expect(updateSupplier(second.id, { code: "ncc001" })).rejects.toBeInstanceOf(SupplierCodeTakenError);
  });

  it("list tìm theo tên, mã và MST rồi trả số phiếu liên kết", async () => {
    await createSupplier(input());
    await createSupplier(input({ code: "NCC002", name: "Nhà cung cấp Bách", taxCode: "0202020202" }));

    expect((await listSuppliers("AN")).map((s) => s.name)).toContain("Nhà cung cấp An");
    expect((await listSuppliers("ncc002")).map((s) => s.code)).toContain("NCC002");
    expect((await listSuppliers("020202")).map((s) => s.taxCode)).toContain("0202020202");
    expect((await listSuppliers())[0].importCount).toBe(0);
  });

  it("đếm phiếu kho theo nhà cung cấp", async () => {
    const supplier = await createSupplier(input());
    expect(await countSupplierTransactions(supplier.id)).toBe(0);
  });
});
