import assert from "node:assert/strict";
import test from "node:test";
import { docLoiBrain } from "../../src/lib/loiBrain.ts";

const phanHoi = (than, status = 400) => Response.json(than, { status });

test("lỗi 4xx của Brain hiện lời thật chứ không phải nhãn brain_unavailable", async () => {
  const r = phanHoi({ error: "brain_unavailable", kind: "bad_request", detail: "tổng gửi kèm khác tổng các dòng" });
  assert.equal(await docLoiBrain(r), "tổng gửi kèm khác tổng các dòng");
});

test("lỗi kiểm đầu vào của Brain (chuỗi JSON pydantic) nêu ô sai, không in nguyên JSON", async () => {
  const detail = JSON.stringify({
    detail: [{ type: "less_than_equal", loc: ["body", "dong", 0, "so_luong"], msg: "x" }],
  });
  assert.equal(
    await docLoiBrain(phanHoi({ error: "brain_unavailable", kind: "bad_request", detail })),
    "Có ô nhập không hợp lệ: dong.0.so_luong.",
  );
});

test("detail là JSON có lời dạng chuỗi thì lấy lời", async () => {
  const detail = JSON.stringify({ detail: "don_vi phải là chuyen, tan hoặc km" });
  assert.equal(
    await docLoiBrain(phanHoi({ error: "brain_unavailable", detail })),
    "don_vi phải là chuyen, tan hoặc km",
  );
});

test("lỗi của chính Body chỉ có error", async () => {
  assert.equal(await docLoiBrain(phanHoi({ error: "Không tìm thấy hoá đơn." })), "Không tìm thấy hoá đơn.");
});

test("lỗi nối Brain nói là chưa nối được, kèm tên dịch vụ", async () => {
  for (const kind of ["unreachable", "timeout", "not_configured"]) {
    assert.equal(
      await docLoiBrain(phanHoi({ kind, detail: "http://10.0.0.5:8000 từ chối" }, 502), "dịch vụ so giá"),
      "Chưa nối được dịch vụ so giá.",
    );
  }
});

test("thân không phải JSON hay rỗng thì hiện mã lỗi", async () => {
  assert.equal(await docLoiBrain(new Response("hỏng", { status: 500 })), "Lỗi 500");
  assert.equal(await docLoiBrain(phanHoi({}, 502)), "Lỗi 502");
});

test("detail không phải chuỗi thì không in [object Object]", async () => {
  assert.equal(await docLoiBrain(phanHoi({ detail: { a: 1 } }, 500)), "Lỗi 500");
});
