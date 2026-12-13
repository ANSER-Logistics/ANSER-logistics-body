import { describe, expect, it } from "vitest";
import { vnStartOfDayMonthsAgo } from "@/server/vnTime";

describe("vnStartOfDayMonthsAgo", () => {
  it.each([
    // 12:00 15/06/2026 giờ VN lùi 3 tháng → 00:00 15/03/2026 giờ VN = 17:00Z 14/03.
    {
      ten: "ngày có ở tháng đích thì giữ nguyên ngày",
      now: "2026-06-15T05:00:00Z",
      months: 3,
      moc: "2026-03-14T17:00:00Z",
    },
    // Tháng 02/2026 không có ngày 31 → lấy 28/02, không tràn sang 03/03.
    { ten: "31/03/2026 lùi 1 tháng → 28/02/2026", now: "2026-03-31T05:00:00Z", months: 1, moc: "2026-02-27T17:00:00Z" },
    // 02/2027 không nhuận → lấy 28/02, không tràn sang 01/03.
    {
      ten: "29/02/2028 lùi 12 tháng → 28/02/2027",
      now: "2028-02-29T05:00:00Z",
      months: 12,
      moc: "2027-02-27T17:00:00Z",
    },
    // 06:30 01/04 giờ VN là 23:30Z 31/03: ngày phải đọc theo giờ VN (01/04), không theo UTC.
    { ten: "ngày được đọc theo giờ VN", now: "2026-03-31T23:30:00Z", months: 1, moc: "2026-02-28T17:00:00Z" },
  ])("$ten", ({ now, months, moc }) => {
    expect(vnStartOfDayMonthsAgo(new Date(now), months).toISOString()).toBe(new Date(moc).toISOString());
  });
});
