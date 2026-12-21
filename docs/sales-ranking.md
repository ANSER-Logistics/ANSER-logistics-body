# Năm mặt hàng có doanh thu cao nhất

Ba báo cáo ngày, tuần và tháng xếp hạng theo doanh thu từng mã hàng, tên và đơn vị lúc bán.
Ví dụ, 10 lít dầu và 2 phuy dầu nằm ở hai dòng riêng.
Khi xoá sản phẩm, mã có thể mất. Khi đó báo cáo nhóm các dòng mất mã theo tên và đơn vị.

API daily-sales bổ sung `product_id` và `unit` trong `top_products`. Số lượng vẫn là số.
Cập nhật cả ba mẫu email trên n8n để hiển thị đơn vị cạnh số lượng.
