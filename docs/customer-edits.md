# Cùng sửa thông tin khách hàng

Form gửi các trường đã sửa kèm giá trị ban đầu trong `expected`.
Ví dụ, đổi tên Lan thành Mai chỉ gửi tên mới và tên cũ. Số điện thoại vừa cập nhật ở tab khác được giữ nguyên.
Nếu cùng sửa số điện thoại, chỉ lần đầu thành công. Lần sau nhận 409 và cần tải lại.
API vẫn nhận PATCH cũ không kèm `expected`. Các yêu cầu đó không kiểm tra xung đột.
