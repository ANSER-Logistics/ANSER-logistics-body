# Nhập danh mục hàng hoá từ Excel MISA

## Chọn kho và duyệt thay đổi

Kho được chọn nhận các mặt hàng mới. Mặt hàng đã có vẫn thuộc kho hiện tại.
Ví dụ, kho A có 10 lít X. Bạn chọn B và nhập file có X tồn 4 lít cùng mặt hàng mới Y.

1. Kiểm tra kho A trên dòng cập nhật X.
2. Nếu định điều chỉnh X ở A, đánh dấu đồng ý cập nhật kho A.
3. Xác nhận ghi. Kho A có phiếu điều chỉnh −6 lít. Kho B nhận Y.

Nếu chỉ muốn nhập vào B, bỏ X khỏi file rồi xem trước lại.
Khi đổi kho nhận hàng mới, bạn cần duyệt lại các kho khác.

### API

Gửi file đến `POST /api/import`. Mỗi dòng trong `capNhat` của hàng hoá có `kho.id` và `kho.ten`.
`khoCapNhat` đếm số dòng theo kho trên toàn bộ file, kể cả sau dòng cập nhật thứ 50.

Khi ghi, gửi lại file, `warehouseId`, `xacNhan=1` và `dauXemTruoc`.
Thêm một trường `xacNhanKho` cho mỗi kho khác cần cập nhật. Giá trị là ID của kho đó.
Thiếu xác nhận, API trả 400 và không ghi dữ liệu. Nếu kho sản phẩm đã đổi, API trả 409.
Khi nhận 409, xem trước lại vì kế hoạch ghi đã thay đổi.

## Mã và tiêu đề

- Số 1 có mẫu Excel `000` được đọc thành mã `001`. Mã dạng văn bản giữ nguyên số 0 đầu.
- Với mã số dài trên 15 chữ số hoặc mẫu phức tạp như `"SP-"000`, hãy nhập mã dưới dạng văn bản. Kiểm tra lại với mã gốc trước khi nhập. Excel có thể đã làm tròn số dài.
- Nếu cả “Số lượng” và “Số lượng tồn” cùng xuất hiện, chỉ giữ cột chứa số tồn thực tế. API báo cả hai tên cột và từ chối file khi tiêu đề còn mơ hồ.
