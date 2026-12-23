# Sửa hồ sơ cá nhân

PATCH /api/auth/me nhận các trường đã sửa và giá trị gốc tương ứng trong expected. Ví dụ, khi thêm số điện thoại lần đầu, gửi `{"phone":"0900000001","expected":{"phone":null}}`. Để xoá số này, gửi `{"phone":null,"expected":{"phone":"0900000001"}}`.

Client cũ thiếu giá trị gốc cho firstName, lastName hoặc phone sẽ nhận 400. Nếu một trường đã đổi, API trả 409 và không ghi bất kỳ trường nào trong yêu cầu. Tải lại trang trước khi sửa tiếp. Đổi riêng mật khẩu vẫn dùng currentPassword và newPassword.
