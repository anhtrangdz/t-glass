# T-Pet 0.1.0

Chọn một trong tám nhân vật pixel bên dưới Dynamic Island. T-Pet chạy độc lập, có thể dùng cùng T-Glass 0.7.1. Gói dựa trên [giao diện JavaScript của jinsb](https://github.com/34306/jinsb/blob/main/source_template/README.md) của Huy Nguyễn (34306). Toàn bộ nhân vật được thiết kế riêng cho T-Pet.

## Cài đặt

1. Bật sẵn Dynamic Island. Mở [nguồn T-Glass](https://raw.githubusercontent.com/anhtrangdz/t-glass/main/repo.json) trong Sources của jinsb và làm mới danh sách.
2. Tìm gói **T-Pet**, chọn **Install**, bật gói và nhấn **Insert**. Nếu một phiên cũ chưa nhận gói mới, mở lại jinsb rồi nhấn **Insert**.
3. Chọn **Nhân vật** trong T-Pet. Mặc định là Momo, cao 30 pt, ở giữa sát mép dưới. Trên SE 3 có thể giảm còn 24–28 pt để tránh hàng biểu tượng đầu tiên. T-Pet cho phép thao tác chạm đi qua nhân vật.
4. Chọn **Êm**, **Bình thường**, **Nhanh** hoặc **Tĩnh**. Tắt T-Pet để gỡ nhân vật. Gói không đổi nền hay viền Island.

| Nhân vật | Hoạt ảnh |
| --- | --- |
| Momo | Bắn tim |
| Yuki | Xích đu trăng |
| Mực | Vờn sao |
| Mầm | Thổi bong bóng |
| Nagi | Nhảy theo hoạt ảnh có sẵn, không đọc âm thanh |
| Bơ | Xích đu hoa |
| Yoru | Cưỡi chổi |
| Bông | Ngủ trên mây |

Mở tệp [preview.html](preview.html) đã tải về bằng trình duyệt để xem từng cảnh. Trong gói, nền phong cảnh và thanh mô phỏng được bỏ đi. Chỉ một nhân vật hiện tại mỗi thời điểm. T-Pet không cần tải ảnh ngoài khi đổi mẫu.

## Trạng thái và giới hạn

Đây là bản thử nghiệm trên mô phỏng, chưa đo độ mượt hay mức dùng pin trên SE 3 thật. Core Animation chạy chuỗi ảnh ở khoảng 24 khung/giây khi chọn **Bình thường**. Nếu cầu nối không hỗ trợ nhóm hoạt ảnh, gói thử cập nhật ở 10 khung/giây. Gói dùng ảnh tĩnh khi nhận trạng thái nguồn điện thấp và dừng chuyển động khi nhận trạng thái màn hình tắt. Mặc định nhân vật ẩn khi khung Island cao hơn 64 pt.

Nếu không thấy nhân vật, bật **Ghi log chẩn đoán**. Dòng `[T-Pet] waiting for Island` cho biết gói chưa tìm được khung phù hợp. Dòng `window clips pet` cho biết thiếu chỗ bên dưới trong cửa sổ hiển thị. Thử giảm chiều cao và khoảng cách. Gói không thay đổi vùng cắt của cửa sổ hệ thống.

## Tạo lại và kiểm tra

Từ thư mục gốc, chạy `node build.mjs` để đóng gói hai mục trong danh mục và `node --test test.mjs pet/test.mjs` để kiểm tra. Node.js 22.15 trở lên hỗ trợ các hàm kiểm tra PNG trong bộ thử nghiệm.

Nếu đổi nét vẽ, chạy `node pet/render.mjs` trước khi đóng gói. Chạy `node pet/check-art.mjs` sau khi đóng gói để so từng khung hình của gói với hình gốc. Hai lệnh này dùng Playwright và Chrome. Các tệp nguồn hình và PNG đều nằm trong thư mục này.
