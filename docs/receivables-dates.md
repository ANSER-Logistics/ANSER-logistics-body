# Ngày lập, hạn trả và ngày thu

Body hiển thị ngày lập và ngày thu theo giờ Việt Nam, kể cả trên máy dùng UTC.
Hoá đơn lập lúc 00h15 ngày 4/3 có thể đặt hạn từ 4/3 hoặc bỏ hạn.
Khi sửa hoá đơn cũ, hạn đã qua vẫn hợp lệ nếu từ ngày lập trở đi.
PATCH trả 400 nếu chọn ngày 3/3 và giữ nguyên hạn cũ.
