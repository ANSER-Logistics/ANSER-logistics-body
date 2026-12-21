# Tra cứu phiếu kho và hoá đơn

## Đổi kho trên hồ sơ sản phẩm

`PATCH /api/products/{id}` chỉ cho đổi kho khi tồn bằng 0 và sản phẩm chưa có phiếu.
Nếu còn tồn hoặc đã có phiếu, API trả 409 và giữ nguyên hồ sơ.
Gửi lại đúng kho hiện tại vẫn cho phép sửa tên hoặc giá.

Ví dụ, kho A nhập 10 lít rồi bán hết 10 lít. Hai phiếu vẫn thuộc A.
Đổi hồ sơ sang B sẽ làm lịch sử và đối soát chạy theo kho mới.
Vì vậy, khi nhận yêu cầu đổi kho, hệ thống khoá dòng sản phẩm trước khi kiểm tra sổ.
Bước kiểm tra và cập nhật dùng cùng một giao dịch.

Thay đổi này không tạo phiếu chuyển kho và không sửa các phiếu từng bị gán sai.
Với dữ liệu cũ, cần đối chiếu chứng từ gốc trước khi quyết định kho ghi nhận.

## Xem lịch sử

Đổi tập kho đưa danh sách phiếu về trang 1. Khoảng ngày, từ khoá và loại phiếu vẫn giữ nguyên.
Đổi thứ tự chọn cùng hai kho A và B không làm mất trang đang xem.

Hai bảng dùng giờ Việt Nam như bộ lọc và chi tiết hoá đơn.
Ví dụ, 17:30 UTC ngày 31/03/2026 hiển thị thành 00:30 ngày 01/04/2026.

## Đối chiếu công nợ

Trong chi tiết hoá đơn, tìm **Mã tham chiếu** dưới tên khách.
Đối chiếu mã này với UUID sau giờ bán trong trường `hoa_don[].so` gửi Brain.
Hai hoá đơn cùng giây, cùng số tiền vẫn có mã riêng.
Đây là mã nội bộ của ANSER, không thay thế số hoá đơn thuế.
