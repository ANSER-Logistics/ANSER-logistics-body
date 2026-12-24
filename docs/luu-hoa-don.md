# Lưu hoá đơn bán hàng

Chọn khách có hồ sơ hoặc nhập tên khách vãng lai. Tên chỉ có dấu cách sẽ bị từ chối trước khi trừ tồn.
Trong lúc lưu, form tạm khoá để phản hồi của hoá đơn trước không xoá dữ liệu mới.
Nếu mất mạng, kiểm tra lịch sử trước khi gửi lại.

## Gửi lại khi mất phản hồi

Ví dụ, lần bán 4 lít đã trừ kho nhưng mạng ngắt trước khi trình duyệt nhận kết quả.
Giữ nguyên form và gửi lại. Nếu máy chủ xác nhận đã ghi, trang tải lại dữ liệu.
Sau khi tải lại trang hoặc đóng form thu tiền, kiểm tra lịch sử trước khi lập lại chứng từ.
Mã thao tác chỉ tồn tại trong bộ nhớ của form.

### Hợp đồng API

Ba đường dẫn POST nhận header tuỳ chọn `Idempotency-Key` dạng UUID.

| Đường dẫn | Phạm vi mã trong một tài khoản |
| --- | --- |
| `/api/inventory/transactions` | Phiếu nhập và xuất dùng chung phạm vi |
| `/api/sales/invoices` | Hoá đơn bán hàng |
| `/api/sales/invoices/[id]/payments` | Khoản thu của từng hoá đơn |

- Cấp mã mới cho từng thao tác độc lập, kể cả hai lần bán giống nhau.
- Dùng lại mã khi gửi lại cùng nội dung và đường dẫn. Đổi nội dung phải cấp mã mới.
- Thiếu header thì API giữ cách ghi cũ. Mã sai định dạng trả 400.
- Lần ghi thành công trả 201. Sau khi qua kiểm tra đầu vào, mã đã ghi trả 409,
  kèm `Idempotency-Replayed: true` và `recordId` của chứng từ gốc.
  Máy chủ đối chiếu mã, không so sánh nội dung hai lần gửi.
  Chỉ coi đây là xác nhận nếu bên gọi đã giữ nguyên nội dung.
- Lỗi 409 thiếu hàng hoặc sai kho không có dấu hiệu này. Form vẫn hiện lỗi.

Máy chủ tạo UUID v8 từ tài khoản, phạm vi và mã thao tác.
PostgreSQL khoá theo mã trong transaction rồi tra khoá chính trước khi cập nhật sổ.
Nếu lần đầu rollback, lần sau có thể ghi. Không cần migration.
Cơ chế này dựa vào sự tồn tại của chứng từ gốc và không sửa các bản ghi trùng trước đây.
