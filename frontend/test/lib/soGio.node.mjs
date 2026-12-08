import assert from "node:assert/strict";
import test from "node:test";
import { docSoGio } from "../../src/lib/soGio.mjs";

const doc = [
  ["13", 13],
  ["13,5", 13.5],
  ["13.5", 13.5],
  [" 0 ", 0],
  ["0,25", 0.25],
  ["720", 720],
];

for (const [chu, mong] of doc) {
  test(`đọc ${JSON.stringify(chu)}`, () => assert.equal(docSoGio(chu), mong));
}

const khongDoc = [
  "",
  " ",
  "13 giờ",
  "mười ba",
  "-1",
  "1,000,5",
  "1.000,5",
  "13,5,5",
  "NaN",
  "Infinity",
  "1e3",
  "721",
  "0x10",
  "13h",
  "٣",
];

for (const chu of khongDoc) {
  test(`không đọc được ${JSON.stringify(chu)} thì trả null, không đổi thành 0`, () =>
    assert.equal(docSoGio(chu), null));
}

test("giá trị không phải chuỗi", () => {
  for (const v of [undefined, null, 13, NaN, {}, []]) assert.equal(docSoGio(v), null);
});

test("trần tuỳ chọn", () => {
  assert.equal(docSoGio("48", 48), 48);
  assert.equal(docSoGio("49", 48), null);
});
