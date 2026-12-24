# Mã Excel và tên kho có dấu tiếng Việt

Hai file Excel có thể cùng hiện mã DẦU nhưng lưu dấu bằng các chuỗi Unicode khác nhau.
Body đưa cả hai về NFC trước khi đối chiếu. Hệ thống cũng bỏ khoảng trắng hai đầu
và ký tự thuộc nhóm Unicode `Default_Ignorable_Code_Point`, gồm U+200B.
Mã 001 vẫn khác 1. DẦU vẫn khác DAU. Khoảng trắng giữa mã được giữ nguyên.

## Nhập Excel MISA (#260)

- Với hàng hoá, khách hàng và nhà cung cấp, Body kiểm tra mã ngay khi đọc file.
  Nếu hai dòng trùng mã, cả hai hiện lỗi trong bản xem trước.
- Khi đối chiếu với dữ liệu cũ, Body cũng chuẩn hoá mã trong bộ nhớ.
  Ví dụ, nhập lại 10 lít và nợ đầu kỳ 100.000đ với dấu tổ hợp sẽ giữ nguyên hai số này.
- Hàng hoá ưu tiên mã khớp cả chữ hoa và chữ thường. Khách hàng và nhà cung cấp
  vẫn đối chiếu không phân biệt hoa thường.
- Nếu còn nhiều ứng viên, Body bỏ qua dòng mơ hồ và báo lỗi. Các dòng hợp lệ vẫn nhập được.
  Đối chiếu chứng từ và công nợ trước khi xử lý bản ghi trùng từ các lần nhập cũ.

## Tạo kho (#261)

`POST /api/warehouses` trả 400 nếu tên chỉ có khoảng trắng hoặc ký tự vô hình.
Tên mới trùng với tên cũ sau chuẩn hoá trả 409. Hai yêu cầu đồng thời tạo cùng tên
chỉ lưu được một kho nhờ ràng buộc duy nhất trên tên đã chuẩn hoá trước khi ghi.

Hai thay đổi không sửa mã hay tên đã lưu và không tự gộp dữ liệu cũ.
