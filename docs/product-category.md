# Tạo sản phẩm chưa phân loại

Trên trang Sản phẩm, chọn **Thêm sản phẩm** rồi chọn **Chưa phân loại** nếu chưa biết nhóm hàng.
Form gửi `categoryId: null` đến `POST /api/products`. Sản phẩm mới không tự nhận danh mục đầu tiên.

Ví dụ, yêu cầu sau tạo sản phẩm chưa phân loại. Thay `<id-kho>` bằng ID kho đang dùng.

```json
{"name":"Dầu","unit":"L","price":30000,"stock":0,"warehouseId":"<id-kho>","categoryId":null}
```

Để tạo hàng có nhóm, gửi ID danh mục hoặc tên nhóm trong `category`.
API vẫn trả 400 nếu bỏ cả hai trường. Khi chưa phân loại, gửi rõ `categoryId: null`.
