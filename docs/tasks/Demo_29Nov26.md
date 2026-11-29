# Buổi thử demo sáng 29/11/2026: cần chuẩn bị gì

> Viết ngày 28/11/2026 cho trưởng nhóm Body. "Brain" là dịch vụ AI và tính toán mà Body gọi qua `frontend/src/server/brain.ts`.
> Mọi dữ liệu trong buổi thử là **hư cấu**.

## 1. Mục tiêu

Chạy thử cả chuỗi Body, database và Brain trên máy demo trước khi đưa cho khách xem. Xong buổi thử phải biết mục nào demo được, mục nào bỏ.

## 2. Việc cần xong trước buổi thử

| Ai | Việc | Biết là xong khi | Trạng thái tối 28/11 |
|---|---|---|---|
| Trưởng nhóm Body | Duyệt và gộp PR sửa ba lỗi hiển thị (PR chứa tệp này) | PR được gộp vào `master` | chờ duyệt |
| Chủ dự án | Chạy notebook Colab để có Brain (có mô hình thì cần GPU L4 hoặc A100) | ô in `BRAIN_URL`, `BRAIN_API_TOKEN` | **sáng 29/11 không lấy được GPU L4/A100**, dùng phương án lùi ở mục 3 |
| Chủ dự án | Bật demo trên máy, nối Body sang Brain trên Colab | hai bộ kiểm cuối cùng báo đạt | chờ dòng trên |
| Cả hai | Đi một lượt kịch bản ở mục 4 | mọi cột "Phải thấy" đúng | chưa làm |

## 3. Cách bật trên máy demo

Máy demo chạy database và Body tại chỗ (không dùng Neon). Brain và hai mô hình chạy trên Colab. Hướng dẫn đầy đủ: [README của bộ demo](https://github.com/ANSER-Logistics/ANSER_AI_Logistics/blob/feat/tich-hop-body/offline_training/demo_mot_may/README.md) trong kho Brain.

1. Colab: mở notebook demo, chọn GPU, **Runtime → Run all**, cho phép truy cập Drive. Chờ ô in hai dòng `BRAIN_URL`, `BRAIN_API_TOKEN` (ước 15 đến 25 phút, chưa đo).
2. Máy demo: lưu hai dòng đó vào `D:\anser-demo\brain_colab.env`.
3. Bật:

   ```powershell
   powershell -ExecutionPolicy Bypass -File D:\anser-demo\brain\offline_training\demo_mot_may\tat_demo.ps1 -Goc D:\anser-demo
   powershell -ExecutionPolicy Bypass -File D:\anser-demo\brain\offline_training\demo_mot_may\bat_demo.ps1 -Goc D:\anser-demo -BuildLai -BrainColab D:\anser-demo\brain_colab.env
   ```

4. Mở `http://localhost:3100`, bấm **Người dùng demo**.

**Phương án lùi** (không lấy được GPU, tình trạng sáng 29/11): chạy notebook **không cần GPU** (ô có `DEMO_KHONG_MODEL=1`, xem README, mục "Không lấy được GPU"), rồi nối bằng đúng các lệnh trên. Brain vẫn ở Colab, không mô hình. Chỉ demo được phần tính bằng mã (**bước 1 đến 6**), không mở khung chat, không nạp tài liệu hay ảnh.

Nếu Body chạy ở máy khác, `frontend/.env.local` cần: `BRAIN_URL`, `BRAIN_API_TOKEN` (đúng hai giá trị ô Colab in), `BRAIN_CHAT_TIMEOUT_MS=240000`; để trống `BRAIN_KB_WORKSPACE`.

## 4. Kịch bản và kết quả phải thấy

Tệp mẫu nằm ở `D:\anser-demo\file_mau\`, sinh lại mỗi lần bật.

| # | Màn hình | Làm | Phải thấy | Đã kiểm |
|---|---|---|---|---|
| 1 | Quản lý kho → **Kiểm sổ từ Excel** | `ton_kho_mau.xlsx` → Kiểm sổ | 8 phát hiện trên 7 mã | 28/11, giao diện |
| 2 | Cảnh báo sổ sách → Sổ có bị sửa hồi tố không | cũ `ton_kho_mau.xlsx`, mới `ton_kho_mau_ban_sau.xlsx` → So hai bản | 21.600.000đ, 3 chỗ. **Bấm vào dòng `DN-SG-18`** để mở bằng chứng: mã tăng đúng bằng lượng đã giảm là `DN-TL-46` | 28/11, qua API; thao tác bấm mở chưa chụp lại |
| 3 | Báo cáo → Lãi gộp theo kỳ → Tháng → Tính lãi gộp | | 4 tháng 08–11: doanh thu 40.000.000 / 85.800.000 / 101.600.000 / 68.240.000; lãi gộp 8.100.000 / 17.650.000 / 18.860.000 / 14.070.000 | 28/11, giao diện |
| 4 | Dòng tiền | `khach_hang_mau.xlsx` → Soi ngay; `nha_cung_cap_mau.xlsx` → Soi ngay; `ton_kho_mau.xlsx` → Nạp tồn kho | khách nợ 520.000.000đ, nợ nhà cung cấp 150.000.000đ, vốn kẹt 663.689.286đ, 7 điểm cần xem | 28/11, giao diện |
| 5 | Cảnh báo sổ sách → **Thuế suất từng mã hàng** | `danh_muc_hang_hoa_mau.xlsx` → Soát thuế suất | 10 mã, 6 diện 8%, 4 cần kế toán xác nhận. Nói rõ đây là **đề xuất** | mới kiểm phần tính, chưa qua giao diện |
| 6 | Khách hàng | | 4 khách với số đơn và tổng mua | 28/11, giao diện |
| 7 | Tài liệu → nạp `quy_che_cong_no_mau.txt`, rồi mở khung chat | hỏi "Theo quy chế bán hàng trả chậm, đại lý cấp 1 được trả chậm tối đa bao nhiêu ngày?" | câu trả lời có **45 ngày** | **chưa chạy** (cần Colab) |
| 8 | Tài liệu → đọc ảnh hoá đơn | `hoa_don_cuoc_mau.png`, rồi `hoa_don_cuoc_mau_sai_tong.png` | tờ đầu tổng 5.184.000, không cần xem lại; tờ hai in 5.284.000 và bị đòi xem lại vì tính ra 5.184.000 | **chưa chạy** (cần Colab, GPU lớn; trên T4 không đọc được ảnh) |

Câu phải giải thích đúng ở bước 3: lãi gộp chỉ tính trên phần doanh thu **có giá vốn**, nên `doanh thu − giá vốn` có thể khác `lãi gộp` (tháng 8 còn 5.200.000 doanh thu chưa có giá vốn).

## 5. Đừng làm trong buổi demo

- Trang **Tự động hoá**, nút "Chạy": máy demo không có n8n.
- Nạp danh mục hàng **thật** có phụ tùng (lọc nhớt, phễu): bảng tra thuế hiện xếp một số tên đó vào diện 8% với lý do sai.
- Nạp bất kỳ tệp thật nào của khách: khi nối Colab, nội dung đi qua đường hầm của bên thứ ba.
- Đăng nhập đi đăng nhập lại: quá 10 lần trong 15 phút sẽ bị khoá. Lỡ bị khoá thì tắt rồi bật lại demo.

## 6. Đính chính so với issue #42

- **Mục 4** (trang Cảnh báo sổ sách không hiện bằng chứng): **sai, không phải lỗi**. Mỗi dòng phát hiện bấm vào sẽ mở bằng chứng.
- **Mục 5** (bảng lãi gộp dễ đọc nhầm): công thức `lãi_gộp = doanh_thu_có_giá_vốn − giá_vốn` đã hiện dưới bảng. Thêm cột riêng là tuỳ chọn, không cần cho buổi demo.
- Mục 6 (soi công nợ hai file cùng lúc) và mục 7 (câu báo lỗi khi kho tài liệu tắt): làm sau demo.

## 7. Khi lên chạy thật

Brain chạy thật chỉ được dùng tối đa **một GPU L4 24 GB**. Colab (kể cả khi bật A100) chỉ để thử.
