# Đối soát kho

GET /api/inventory/reconcile so sánh tồn sản phẩm với tổng số lượng có dấu của các phiếu. Sản phẩm chưa có phiếu có số dư sổ bằng 0.

PostgreSQL tính diff bằng tồn trừ số dư sổ trên kiểu numeric. Tồn 1,001 và sổ 1 trả diff 0,001. Đảo hai số trả -0,001. Cả hai đều được tính vào mismatchCount. API chỉ đọc dữ liệu.
