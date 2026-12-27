# Giá vốn bình quân sau khi nhập kho

Body quy số lượng về phần nghìn rồi nhân với đơn giá nguyên đồng.
Sau khi cộng giá trị hai lô, Body chia cho tổng số lượng và làm tròn đến đồng gần nhất.
Hai lô 0,1 lít giá 10.000 và 10.001 đồng cho giá vốn 10.001 đồng mỗi lít.

Phiếu thiếu đơn giá giữ giá vốn cũ. Nếu hàng còn tồn nhưng chưa biết giá vốn, giá vốn vẫn để trống.
Cách tính áp dụng cho phiếu mới. Dữ liệu cũ giữ nguyên.

## Nhập Excel MISA

Khi có cả số lượng và giá trị tồn, Body chia giá trị tồn cho số lượng dương. Giá vốn được làm tròn đến đồng gần nhất, nửa đồng làm tròn lên. Ví dụ, 272 ml trị giá 3.451đ cho giá vốn 12.688đ/lít.

Công nợ khách hàng và nhà cung cấp được làm tròn đến hai chữ số thập phân trước khi so sánh. Nửa đơn vị cuối làm tròn ra xa 0, như PostgreSQL. Ví dụ, 123,456 thành 123,46 và −1,005 thành −1,01. Nhập lại cùng file sẽ giữ nguyên số đã lưu. Thiếu cột công nợ vẫn giữ nguyên dữ liệu cũ.
