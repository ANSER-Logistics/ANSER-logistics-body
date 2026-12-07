import assert from "node:assert/strict";
import test from "node:test";
import { isMockReply, readChatHealth } from "../../../src/components/dashboard/brainChatHealth.mjs";

const cases = [
  ["mô hình tắt", { engine_ready: false }, "off"],
  ["mô hình sẵn sàng", { engine_ready: true }, "ready"],
  ["Brain cũ thiếu engine_ready", { configured: true, ok: true }, "unknown"],
  ["chưa cấu hình", { configured: false, engine_ready: true }, "off"],
  ["Brain báo lỗi", { ok: false, engine_ready: true }, "off"],
  ["giá trị không phải boolean", { engine_ready: "false" }, "unknown"],
];

for (const [name, body, expected] of cases) {
  test(name, async (t) => {
    const fetch = t.mock.method(globalThis, "fetch", async () => Response.json(body));
    assert.equal(await readChatHealth(), expected);
    assert.equal(fetch.mock.callCount(), 1);
    const [url, options] = fetch.mock.calls[0].arguments;
    assert.equal(url, "/api/ai/health");
    assert.equal(options.cache, "no-store");
  });
}

test("lỗi HTTP không xác nhận trạng thái mô hình", async (t) => {
  t.mock.method(globalThis, "fetch", async () => new Response(null, { status: 503 }));
  assert.equal(await readChatHealth(), "unknown");
});

test("mở lại khung chat lấy trạng thái mới sau khi Brain khởi động", async (t) => {
  let ready = false;
  t.mock.method(globalThis, "fetch", async () => Response.json({ engine_ready: ready }));
  assert.equal(await readChatHealth(), "off");
  ready = true;
  assert.equal(await readChatHealth(), "ready");
});

test("câu giả của Brain không mô hình bị nhận ra, dù là chuỗi JSON hay object", () => {
  assert.equal(isMockReply('{"mock_response": "LOCAL mock chat response."}'), true);
  assert.equal(isMockReply({ mock_response: "LOCAL mock chat response." }), true);
  assert.equal(isMockReply("Doanh thu tháng này là 12.000.000 đ."), false);
  assert.equal(isMockReply(""), false);
  assert.equal(isMockReply(null), false);
  assert.equal(isMockReply(undefined), false);
});
