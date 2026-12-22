# Sửa thông tin doanh nghiệp và nhân viên

Hai API dành cho quản trị viên áp dụng cùng quy tắc khi lưu.

- `PATCH /api/settings/company`
- `PATCH /api/employees/{id}`

Chỉ gửi trường đã sửa. Với mỗi trường, gửi giá trị lúc mở form trong `expected`.
Ví dụ, khi thay số điện thoại doanh nghiệp, gửi nội dung sau.

```json
{ "phone": "0900000002", "expected": { "phone": "0900000001" } }
```

Khi xoá chức vụ nhân viên, gửi giá trị mới là `null`.

```json
{ "position": null, "expected": { "position": "Thủ kho" } }
```

Giữ nguyên `null` và thời điểm ISO của `hireDate` trong `expected`.
Client cũ cần bổ sung `expected` trước khi gửi thay đổi.

| HTTP | Kết quả |
| --- | --- |
| 200 | Trả bản ghi sau khi lưu. Nếu không có trường cần sửa, trả bản ghi hiện tại. |
| 400 | Thiếu hoặc sai kiểu giá trị đối chiếu. Kiểm tra từng trường đã gửi. |
| 404 | Không tìm thấy nhân viên. |
| 409 | Ít nhất một trường đã đổi. Không ghi trường nào trong yêu cầu này. |

API đối chiếu ngay trong câu lệnh UPDATE. Hai người có thể sửa riêng điện thoại và email.
Khi gặp 409, giữ lại bản nháp và đối chiếu với dữ liệu mới trước khi gửi lại.

## Khi mạng chậm hoặc mất kết nối

- Trang Cài đặt giữ phần nhập thêm trong lúc chờ lưu.
- Trang Nhân sự khoá các ô trong lúc lưu. Phản hồi cũ không đóng form vừa mở.
- Nếu tải lỗi, bấm **Thử lại**. Nếu mất kết nối khi lưu hoặc xoá, kiểm tra dữ liệu trước khi thử lại.

Các ca hồi quy nằm trong `frontend/test/app/dashboard/staff/profileEdits.test.ts`.
