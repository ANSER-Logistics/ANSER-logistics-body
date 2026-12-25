# Nhập báo cáo Excel và khởi tạo dữ liệu mẫu

## Khi nhập Excel

- Nếu ô số lượng tồn, giá trị tồn hoặc công nợ bị gộp, Body báo địa chỉ ô trên từng dòng liên quan. Ví dụ, gộp D2:D3 khiến cả dòng 2 và 3 bị loại. Hãy tách ô rồi kiểm tra số liệu từng dòng. Các dòng hợp lệ vẫn được nhập.
- Body bỏ qua tiêu đề lặp khi tất cả cột đã nhận diện khớp với tiêu đề đầu bảng sau chuẩn hoá.
- Nếu cột mã chứa nhãn như “Tổng cộng” hoặc “Tổng phụ”, Body báo lỗi dòng đó. Hãy tách dòng tổng khỏi bảng nhập. Mã CONG và tên “Tổng công ty ABC” vẫn hợp lệ.
- Quy tắc xử lý dòng ẩn giữ nguyên. Với file đã nhập trước đây, cần đối chiếu số liệu với bản gốc.

## Khi khởi động bản demo

Hai tiến trình khởi tạo dùng chung khoá giao dịch PostgreSQL. Tiến trình thứ hai chờ rồi kiểm tra dữ liệu đã ghi.
Nếu lỗi xảy ra ở phiếu nhập thứ ba, PostgreSQL hoàn tác toàn bộ lần khởi tạo đó.
Khởi động lại trên cơ sở dữ liệu trống sẽ tạo 5 sản phẩm, 4 phiếu nhập và 1 quy tắc cảnh báo.

Cơ chế này không tự bù phiếu thiếu từ lần chạy bản cũ. Cần đối chiếu trước khi sửa dữ liệu đã có.
