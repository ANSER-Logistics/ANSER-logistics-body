# Kho của phiếu nhập và xuất

POST /api/inventory/transactions cần thêm expectedWarehouseId từ sản phẩm đã chọn. Client cũ thiếu mã kho nhận 400. Sau khi khoá sản phẩm, nếu kho đã đổi, API trả 409 và giữ nguyên tồn, giá vốn và sổ. Tải lại trước khi lập phiếu mới.

Để kiểm tra hai thứ tự ghi, tạo database PostgreSQL trống riêng ở 127.0.0.1 có tên bắt đầu bằng body_test_. Đặt BODY_PG_TEST_DB bằng tên đó, cùng PGUSER, PGPORT và PGPASSWORD của máy thử. Trong frontend chạy `pnpm exec vitest run warehouse.postgres`. Test áp dụng migration và để lại dữ liệu mẫu. Không đặt BODY_PG_TEST_DB thì bỏ qua test này.
