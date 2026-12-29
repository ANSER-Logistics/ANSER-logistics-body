# Tải báo giá Word

Với mẫu `bao_gia`, mỗi dòng gửi đến `POST /api/ai/document` cần có đơn giá đang hiển thị.

```json
{"mau":"bao_gia","customerName":"Lan","items":[{"productId":"<UUID>","quantity":2,"expectedUnitPrice":10000}]}
```

API trả 400 nếu thiếu giá hoặc giá không phải số nguyên không âm trong giới hạn an toàn.
Nếu giá đã tăng lên 15.000đ, API trả 409 trước khi gọi Brain. Tải lại trang và kiểm tra giá mới.
Server vẫn tính thành tiền từ giá trong danh mục.

Khi đã chọn khách bằng `customerId`, API trả 409 nếu hồ sơ không còn hoặc tên trống.
Hãy tải lại và chọn lại khách. Với khách vãng lai, bỏ `customerId` và nhập tên.
