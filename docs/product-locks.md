# Khoá sản phẩm khi bán và nhập Excel

Hai hoá đơn có thứ tự A–B và B–A cùng khoá theo UUID tăng dần. Thứ tự dòng dùng để ghi hoá đơn vẫn theo yêu cầu ban đầu. Khi cập nhật sản phẩm có sẵn từ Excel, Body cũng dùng thứ tự UUID.

Nếu PostgreSQL huỷ giao dịch với mã 40P01, API trả 409. Kiểm tra lại tồn trước khi bán. Với Excel, xem trước lại file trước khi xác nhận.

Tạo database PostgreSQL trống trên 127.0.0.1 có tên bắt đầu bằng body_test_. Đặt BODY_PG_TEST_DB bằng tên đó cùng PGUSER, PGPORT, PGPASSWORD. Trong frontend chạy `pnpm exec vitest run productLocks`. Test áp dụng migration và để lại dữ liệu mẫu. Không đặt BODY_PG_TEST_DB thì chỉ chạy test đơn vị.
