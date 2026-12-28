# Kiểm tra giao diện Body trên màn hình hẹp

## Những thay đổi cần kiểm tra

- Trên màn hình dưới 1024px, trang Sản phẩm trình bày mỗi mặt hàng thành một thẻ có nút Sửa và Xoá. Bảng ở các trang khác cuộn ngang trong vùng riêng.
- Khi chiều rộng dưới 1280px, dòng bán hàng đặt số lượng dưới ô chọn sản phẩm. Kiểm tra sau khi thêm và xoá dòng thứ hai. Nút Hỏi ANSER nằm trên thanh đầu trang.
- Mở menu tài khoản, bấm ra ngoài hoặc nhấn Esc. Menu đóng. Esc đưa tiêu điểm về ảnh đại diện.
- Hộp thoại khách hàng, nhân viên, tài khoản, phiếu kho, sản phẩm và nhập Excel dùng DashboardDialog. Tab ở trong hộp. Esc đóng hộp khi không ghi dữ liệu. Trên màn hình thấp, cuộn trong hộp để tới nút cuối.
- Trong bản xem trước Excel, đối chiếu một dòng mới có 3 lít và giá trị tồn 50.000đ. Giá trị lấy trực tiếp từ tệp, không nhân lại giá vốn đã làm tròn. Giá trị tồn để trống hiện dấu gạch ngang, 0 hiện 0 ₫.
- Khi dịch vụ AI chưa bật, trang đọc hoá đơn hướng dẫn liên hệ quản trị viên.

## Thử trên Chromium

Dùng bản demo chạy riêng trên máy, có sản phẩm SP-001. Không bật dữ liệu mẫu trên máy chủ thật.

Từ thư mục frontend, nếu máy đã có Python, Playwright cho Python và Chromium, chạy:

```sh
python test/components/dashboard/check_dashboard_ui.py 3100
```

Thay 3100 bằng cổng demo. Bài thử dùng nút điền tài khoản demo, không lưu dữ liệu.
Kích thước thử gồm 375 × 812, 1440 × 900, 640 × 800, 812 × 375 và 320 × 568.
Bộ Vitest và CI hiện tại không cần Python.

## Giới hạn đăng nhập

Mỗi tiến trình giữ giới hạn 10 lượt trong 15 phút theo IP và email, gồm cả lần thành công.
Nếu cả 10 lượt đều sai, lần tiếp theo báo sai quá nhiều lần. Nếu có lượt đúng, thông báo nêu giới hạn chung.
Phản hồi 429 có trường Retry-After tính bằng giây. Giao diện làm tròn lên theo phút nếu còn ít nhất 60 giây.
