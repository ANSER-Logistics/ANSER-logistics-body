# Sửa lịch báo cáo

Khi quản trị viên chọn **Đặt giờ chạy**, Body đọc lịch từ n8n qua `GET /api/automation/rules/[id]/schedule`.
Ví dụ, lịch tháng ngày 15 lúc 9h vẫn giữ ngày 15 khi đổi sang 10h.
Lịch tuần dùng 0 cho Chủ nhật. Lịch ngày chỉ trả giờ.
Nếu có nhiều mốc chạy hoặc n8n không phản hồi, form sẽ đóng để tránh ghi đè lịch.

Khi đóng lịch sử hoặc chọn quy tắc khác, Body huỷ yêu cầu cũ và bỏ qua phản hồi đến muộn.

Lịch tháng hỗ trợ ngày 1 đến 28. Nếu lịch cũ chạy ngày 29, 30 hoặc 31, GET trả 409.
Quản trị viên cần kiểm tra lịch trong n8n. Body giữ nguyên ngày đã đặt.
