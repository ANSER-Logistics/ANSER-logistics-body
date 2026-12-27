# Cập nhật công nợ sau khi lưu

Sau khi ghi thu hoặc đổi hạn thành công, Body tải lại chi tiết hoá đơn và số hoá đơn quá hạn.
Nếu tải chi tiết lỗi, giao diện ẩn form cũ. Nút **Tải lại hoá đơn** chỉ đọc dữ liệu.
Ví dụ, sau khi thu đủ 100.000đ, người dùng có thể tải lại mà không gửi thêm khoản thu.
Chuông ẩn số khi đang tải hoặc gặp lỗi và bỏ qua phản hồi cũ.

## Bảng Công nợ

Sau mỗi lần ghi thu hoặc đổi hạn, bảng chỉ nhận kết quả của lần tải mới nhất. Ví dụ, sau khi thu đủ 100.000đ, phản hồi cũ còn nợ 60.000đ hoặc lỗi 503 sẽ bị bỏ qua.

Ngày bán theo giờ Việt Nam. Hoá đơn lập lúc 17:05 UTC ngày 3/3 hiện ngày 4/3 trên cả bảng và chi tiết.

## Giao dịch phát sinh trong lúc tải (#249)

Mỗi lần tải báo cáo doanh thu hoặc bảng công nợ dùng dữ liệu tại truy vấn đầu tiên của lần tải đó. Hai màn hình có thể tải vào hai thời điểm khác nhau.

- Nếu vừa bán thêm 100.000đ giữa hai truy vấn, cả tổng doanh thu và số theo kho cùng giữ giá trị cũ. Tải lại để thấy khoản bán mới.
- Nếu vừa bỏ hạn thanh toán, hoá đơn vẫn thuộc nhóm có hạn trong lần tải đang chạy. Lần tải sau chuyển hoá đơn sang nhóm chưa có hạn.
- Nếu tải báo cáo qua nửa đêm, tổng doanh thu, số theo kho và hai biểu đồ vẫn dùng chung kỳ 7 ngày. Ví dụ, kỳ 25–31/12 chuyển sang 26/12–01/01 khi tải lại sau giao thừa.
