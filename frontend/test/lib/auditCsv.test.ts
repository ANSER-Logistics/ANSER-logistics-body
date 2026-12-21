import { expect, it } from "vitest";
import { csvCell } from "@/lib/auditCsv";

it.each(["=1+1", " +2", "-3", "@abc", "\t=1", "\uFEFF=1", "＝1"])("xuất %j dưới dạng văn bản", (value) => {
  expect(csvCell(value)).toBe("'" + value);
});

it("giữ nguyên ranh giới ô và kiểu số", () => {
  expect(csvCell('Dầu";=1')).toBe('"Dầu"";=1"');
  expect(csvCell("A\r=1")).toBe('"A\r=1"');
  expect(csvCell("=1,2")).toBe('"\'=1,2"');
  expect(csvCell("\n=1")).toBe('"\'\n=1"');
  expect(csvCell(-500)).toBe("-500");
  expect(csvCell(null)).toBe("");
});
