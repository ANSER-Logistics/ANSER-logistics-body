import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { it, expect, vi } from "vitest";
import Payment from "@/components/dashboard/ThanhToanHoaDon";
import type { InvoiceDetail } from "@/server/store/history";
it("giữ ngày lập và ngày thu theo giờ Việt Nam lúc nửa đêm", () => {
  vi.stubGlobal("React", React);
  try {
    const data: InvoiceDetail = {
      invoice: {
        id: "a",
        createdAt: new Date("2026-03-03T17:15Z"),
        customerName: "Lan",
        customerId: null,
        warehouseId: null,
        note: null,
        total: 100000,
        dueDate: null,
      },
      items: [],
      payments: [
        { id: "b", invoiceId: "a", paidAt: new Date("2026-03-04T17:00Z"), amount: 20000, method: "cash", note: null },
      ],
    };
    const html = renderToStaticMarkup(
      React.createElement(Payment, { data: { ...data, canEditDueDate: true }, taiLai: async () => {} }),
    );
    expect(html).toContain('min="2026-03-04"');
    expect(html).toContain("05/03/2026");
    const staff = renderToStaticMarkup(
      React.createElement(Payment, { data: { ...data, canEditDueDate: false }, taiLai: async () => {} }),
    );
    expect(staff).not.toContain("Lưu hạn");
    expect(staff).not.toContain('type="date"');
    expect(staff).toContain("Hạn thanh toán");
    expect(staff).toContain("Ghi thu");
  } finally {
    vi.unstubAllGlobals();
  }
});
