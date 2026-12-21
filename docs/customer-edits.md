# Cùng sửa thông tin khách hàng

## PATCH /api/customers/{id}

Chỉ quản trị viên được sửa khách hàng. Khi mở form, lưu lại giá trị ban đầu của từng trường.
Chỉ gửi trường cần sửa và giá trị ban đầu tương ứng trong `expected`.

Ví dụ, khách hàng Lan chưa có số điện thoại. Để đổi tên thành Mai và thêm số, gửi yêu cầu sau.

```json
{
  "name": "Mai",
  "phone": "0901",
  "expected": { "name": "Lan", "phone": null }
}
```

Nếu tab khác vừa đổi địa chỉ, yêu cầu trên vẫn giữ địa chỉ mới.
Nếu tab khác vừa thêm số điện thoại, API trả 409 và giữ nguyên cả tên lẫn số.

| HTTP | Cách xử lý |
| --- | --- |
| 200 | Dùng bản ghi trong `customer` để cập nhật form. Gửi `{}` chỉ trả về bản ghi hiện tại. |
| 400 | Kiểm tra `expected` và từng trường cần ghi. Giá trị ban đầu phải là chuỗi hoặc `null`. Riêng `name` phải là chuỗi. |
| 404 | Kiểm tra lại ID khách hàng. |
| 409 | Giữ bản nháp, tải lại khách hàng và để người dùng đối chiếu trước khi lưu lại. |

## Cập nhật ứng dụng cũ

Các yêu cầu ghi thiếu `expected` trước đây vẫn được chấp nhận. Nay API trả 400.
Lấy dữ liệu gốc từ lúc mở form, tránh tự lấy lại ngay trước khi gửi.
Để xoá số 0901, gửi `{"phone": null, "expected": {"phone": "0901"}}`.
