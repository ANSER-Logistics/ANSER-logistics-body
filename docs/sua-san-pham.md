# Sửa sản phẩm

Đổi tên giữ nguyên danh mục và giá vốn mới nhất. Hàng chưa phân loại vẫn giữ lựa chọn đó.
Form chỉ gửi các trường đã đổi. Khi sửa giá vốn, form gửi thêm expectedCost là giá vốn lúc mở.
Nếu giá đã đổi, API trả 409 và từ chối toàn bộ thay đổi. Đóng rồi mở lại để kiểm tra.
Giá vốn chưa biết dùng null, khác với 0 đồng. Client cũ chưa gửi expectedCost vẫn được hỗ trợ.
