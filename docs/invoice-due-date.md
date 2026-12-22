# Hạn thanh toán hoá đơn

GET /api/sales/invoices/[id] trả thêm canEditDueDate. Chỉ admin thấy nút Lưu hạn. Nhân viên vẫn xem hạn và ghi thu.

PATCH /api/sales/invoices/[id] yêu cầu quyền admin và hai trường ngày theo giờ Việt Nam. Ví dụ khi xoá hạn ngày 15/3, gửi `{"dueDate":null,"expectedDueDate":"2026-03-15"}`. Nếu trước đó chưa có hạn, gửi expectedDueDate bằng null.

Client cũ cần bổ sung expectedDueDate. Thiếu trường này hoặc sai định dạng trả 400. Nếu hạn trong sổ đã thay đổi, API trả 409 và giữ nguyên dữ liệu. Đóng rồi mở lại hoá đơn để xem hạn mới trước khi quyết định.
