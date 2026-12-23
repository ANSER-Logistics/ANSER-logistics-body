import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/server/db/client", () => import("@test/db"));

import { db, resetDb } from "@test/db";
import { customers, salesInvoices } from "@/server/db/schema";
import {
  addPayment,
  demQuaHan,
  InvalidPaymentError,
  InvoiceNotFoundError,
  listReceivables,
  setDueDate,
} from "@/server/store/receivables";

beforeEach(resetDb);

const BAY_GIO = new Date("2026-12-07T03:00:00Z"); // 10:00 ngày 07/12 giờ Việt Nam
const KHONG_CO = "00000000-0000-0000-0000-000000000000";

async function hoaDon(total: number, han: string | null) {
  const [h] = await db
    .insert(salesInvoices)
    .values({
      customerName: "Khách Mẫu",
      total,
      dueDate: han ? new Date(han) : null,
      createdAt: new Date("2026-11-01T03:00:00Z"),
    })
    .returning();
  return h;
}

describe("công nợ phải thu", () => {
  it("chia nhóm theo ngày Việt Nam; hoá đơn không hạn chỉ đếm, nợ đầu kỳ cộng riêng", async () => {
    await hoaDon(100, "2026-12-05T03:00:00Z"); // quá hạn 2 ngày
    await hoaDon(200, "2026-12-14T03:00:00Z"); // còn 7 ngày
    await hoaDon(400, "2026-12-15T03:00:00Z"); // còn 8 ngày
    await hoaDon(999, null);
    await db.insert(customers).values([
      { name: "A", openingDebt: 50 },
      { name: "B", openingDebt: 0 },
    ]);

    const kq = await listReceivables(BAY_GIO);
    expect(kq.items.map((x) => [x.group, x.daysLeft, x.remaining])).toEqual([
      ["qua_han", -2, 100],
      ["sap_den_han", 7, 200],
      ["chua_den_han", 8, 400],
    ]);
    expect(kq.summary).toEqual({
      all: { count: 3, amount: 700 },
      overdue: { count: 1, amount: 100 },
      dueSoon: { count: 1, amount: 200 },
    });
    expect(kq.noDueDate).toEqual({ count: 1 });
    expect(kq.openingDebt).toEqual({ count: 1, amount: 50 });
    expect(await demQuaHan(BAY_GIO)).toEqual(kq.summary.overdue);
  });

  it("thu đủ thì ra khỏi danh sách và khỏi số quá hạn", async () => {
    const h = await hoaDon(100, "2026-12-05T03:00:00Z");
    expect(await addPayment({ invoiceId: h.id, amount: 40, method: "cash", laAdmin: false })).toMatchObject({
      remaining: 60,
    });
    expect((await listReceivables(BAY_GIO)).items[0]).toMatchObject({ paid: 40, remaining: 60 });
    await addPayment({ invoiceId: h.id, amount: 60, method: "bank_transfer", laAdmin: false });
    expect((await listReceivables(BAY_GIO)).items).toEqual([]);
    expect(await demQuaHan(BAY_GIO)).toEqual({ count: 0, amount: 0 });
  });

  it("từ chối khoản thu sai", async () => {
    const h = await hoaDon(100, "2026-12-05T03:00:00Z");
    const thu = (them: Partial<Parameters<typeof addPayment>[0]>) =>
      addPayment({ invoiceId: h.id, amount: 10, method: "cash", laAdmin: true, ...them });

    await expect(thu({ amount: 0 })).rejects.toThrow("số nguyên khác 0");
    await expect(thu({ amount: 1.5 })).rejects.toThrow(InvalidPaymentError);
    await expect(thu({ amount: -5, laAdmin: false })).rejects.toThrow("Chỉ quản trị viên");
    await expect(thu({ amount: -5 })).rejects.toThrow("kèm lý do");
    await expect(thu({ amount: -5, note: "nhập nhầm" })).rejects.toThrow("không thể âm");
    await expect(thu({ amount: 101 })).rejects.toThrow("Thu vượt số còn nợ");
    await expect(thu({ paidAt: new Date("2026-10-31T03:00:00Z") })).rejects.toThrow("trước ngày lập hoá đơn");
    await expect(thu({ invoiceId: KHONG_CO })).rejects.toThrow(InvoiceNotFoundError);
    expect((await listReceivables(BAY_GIO)).items[0]).toMatchObject({ paid: 0, remaining: 100 });
  });

  it("đặt và bỏ hạn thanh toán", async () => {
    const h = await hoaDon(100, null);
    await setDueDate(h.id, new Date("2026-12-01T03:00:00Z"), null);
    expect((await listReceivables(BAY_GIO)).items).toHaveLength(1);
    await setDueDate(h.id, null, "2026-12-01");
    expect((await listReceivables(BAY_GIO)).items).toHaveLength(0);
    await expect(setDueDate(KHONG_CO, null, null)).rejects.toThrow(InvoiceNotFoundError);
  });
});

describe("ghi thu lùi ngày", () => {
  async function tao() {
    const h = await hoaDon(100000, "2026-12-05T03:00:00Z");
    return (amount: number, day: string, time = "00:00") =>
      addPayment({
        invoiceId: h.id,
        amount,
        method: "cash",
        laAdmin: true,
        note: "Sửa số thu",
        paidAt: new Date(`2026-11-${day}T${time}:00+07:00`),
      });
  }
  it("hoàn tác nếu ngày 06 đã thu 180.000đ dù tổng cuối là 100.000đ", async () => {
    const thu = await tao();
    await thu(100000, "06");
    await thu(-80000, "07");
    await expect(thu(80000, "05")).rejects.toThrow("06/11/2026");
    expect((await listReceivables(BAY_GIO)).items[0]).toMatchObject({ paid: 20000, remaining: 80000 });
  });
  it("không dùng tiền hôm sau để bù số âm hôm trước", async () => {
    const thu = await tao();
    await thu(60000, "06");
    await expect(thu(-60000, "05", "23:59")).rejects.toThrow("05/11/2026");
    expect((await listReceivables(BAY_GIO)).items[0].paid).toBe(60000);
  });
  it("gộp cùng ngày Việt Nam và chấp nhận hai biên 0 và 100.000đ", async () => {
    const thu = await tao();
    await thu(60000, "05", "23:59");
    await thu(-60000, "05");
    await thu(40000, "07");
    expect((await thu(60000, "06")).remaining).toBe(0);
  });
});
