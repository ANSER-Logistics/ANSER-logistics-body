import { expect, it } from "vitest";
import { employeeLabels } from "@/lib/employeeLabels";
it("phân biệt bằng ID nếu thiếu thông tin hoặc trùng cả chức vụ và điện thoại", () => {
  for (const phone of [null, "0900000000"]) {
    const people = ["abcd-1", "abcd-2"].map((id) => ({ id, name: "An", position: null, phone }));
    const labels = employeeLabels(people);
    expect(labels.get("abcd-1")).toContain("abcd-1");
    expect(labels.get("abcd-2")).toContain("abcd-2");
    expect(employeeLabels([...people].reverse())).toEqual(labels);
  }
});
it("không thêm điện thoại vào tên duy nhất", () => {
  expect(employeeLabels([{ id: "a", name: "Mai", position: "Kho", phone: "123" }]).get("a")).toBe("Mai");
});
