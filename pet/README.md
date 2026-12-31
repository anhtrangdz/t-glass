# T-Pet 0.3.2

Bản 0.3.2 cập nhật vị trí theo sự kiện đổi kích thước của Island. Khi đăng ký được sự kiện, gói giảm kiểm tra định kỳ từ bốn lần xuống một lần mỗi giây. Pet chuyển sang ảnh tĩnh khi iOS báo nhiệt độ nghiêm trọng hoặc tới hạn, kể cả khi đã tắt tùy chọn tiết kiệm pin.

Bản 0.3.1 dùng riêng một khung hình nhỏ ở chế độ Tĩnh và khi tiết kiệm pin được kích hoạt. Khi pet ẩn liên tục khoảng 6 giây, gói bỏ ảnh khỏi khung hiển thị để hệ thống có thể thu hồi bộ nhớ. Lúc hiện lại, gói chỉ nạp ảnh đang chọn. Nếu hệ thống gỡ một hoạt ảnh, T-Pet thử lại bằng Core Animation.

Khi còn nhận được sự kiện và Island vẫn gắn đúng chỗ, gói theo dõi khung hiện có. Nếu mất sự kiện hoặc cửa sổ bị thay, gói tìm lại Island và bỏ qua lớp T-Glass. Số đo RAM thực tế còn phụ thuộc iOS và jinsb.

Bản 0.3.0 thêm điều khiển vị trí cho tất cả nhân vật, giữ Goku ở dạng tóc bạc sau khi thức tỉnh và giảm kích thước ảnh Truy đuổi, Bộc phát khí từ 2880 × 2460 xuống 1920 × 1650 pixel. Cả hai cảnh vẫn có 120 khung hình. Trình đóng gói kiểm tra [giới hạn tải 2 MiB của jinsb](https://github.com/34306/jinsb/blob/4f10e29bcc2f01d9b9ec2c1f642d7ed1fdfc5758/jinsb/Sources.m#L9).

T-Pet thêm 5 cảnh Goku vào bộ 8 nhân vật pixel. Gói chạy độc lập, có thể dùng cùng T-Glass 0.7.3 và dựa trên [giao diện JavaScript của jinsb](https://github.com/34306/jinsb/blob/main/source_template/README.md) của Huy Nguyễn (34306). Sprite Goku Ultra Instinct do **que- / qsab101 (DeviantArt)** thực hiện, theo ghi công trên bộ hình người dùng cung cấp.

## Cài đặt

1. Bật sẵn Dynamic Island. Mở [nguồn T-Glass](https://raw.githubusercontent.com/anhtrangdz/t-glass/main/repo.json) trong Sources của jinsb và làm mới danh sách.
2. Tìm gói **T-Pet**, kiểm tra phiên bản **0.3.2** và chọn **Update** nếu đã cài hoặc **Install** khi cài lần đầu. Bật gói và nhấn **Insert**. Nếu một phiên cũ chưa nhận gói mới, mở lại jinsb rồi nhấn **Insert**.
3. Chọn **Nhân vật** trong T-Pet. Mặc định là Momo, cao 30 pt, ở giữa sát mép dưới. Trên SE 3 có thể giảm còn 24–28 pt để tránh hàng biểu tượng đầu tiên. T-Pet cho phép thao tác chạm đi qua nhân vật.
4. Chọn **Êm**, **Bình thường**, **Nhanh** hoặc **Tĩnh**. Tắt T-Pet để gỡ nhân vật. Gói không đổi nền hay viền Island.

## Vị trí

Chọn **Gần cột sóng** để đặt pet sát bên trái hoặc **Gần pin** để đặt sát bên phải, ngay dưới thanh trạng thái. Đây là các vị trí đặt sẵn. Nếu đã di chuyển cột sóng bằng tweak khác, bạn có thể căn lại bằng X và Y.

Chọn **Toàn màn hình** để bắt đầu từ tâm. X đi từ trái (−100) sang phải (+100), Y từ trên (−100) xuống dưới (+100). Giá trị 0 giữ vị trí đã chọn trên từng trục. Z chỉnh độ phóng đại từ 50% đến 200%. T-Pet giới hạn kích thước theo phần màn hình khả dụng để tránh cắt ảnh. Khi dùng các vị trí này, pet vẫn hiện lúc mở rộng nhạc và có thể che nội dung. Pet cho phép thao tác chạm đi qua.

## Chọn Goku

Trong **Nhân vật**, chọn **Goku** rồi mở **Hiệu ứng Goku**. Mặc định là **Kamehameha**. Dùng **Đổi chiều Goku** để đảo hướng. Thức tỉnh chạy một lần rồi lặp hào quang tóc bạc. Đổi sang cảnh khác và quay lại để xem lại màn biến hình. Bốn cảnh còn lại lặp sau 5 giây ở tốc độ bình thường.

| Cảnh | Vị trí |
| --- | --- |
| Thức tỉnh | Goku biến hình ở giữa, dưới Island |
| Truy đuổi | Hai bóng đuổi nhau dọc viền và qua hai đầu bo |
| Thuấn di | Lướt qua lại bên dưới Island |
| Kamehameha | Tụ khí và bắn chưởng từ bên này sang bên kia |
| Bộc phát khí | Sóng năng lượng từ phía dưới lan lên hai bên |

Để Truy đuổi và Bộc phát khí chạy sát viền, chọn **Dynamic Island**, đặt X và Y về 0, Z về 100%. Khi chọn vị trí khác, cả quỹ đạo sẽ đi theo pet. Ở chế độ Dynamic Island, tùy chọn ẩn khi mở rộng nhạc được bật mặc định. Nếu tắt tùy chọn này, cả cảnh sẽ nằm dưới khung nhạc.

## Tám nhân vật cũ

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

Mở tệp [preview.html](preview.html) đã tải về bằng trình duyệt để xem tám mẫu ban đầu. Trong gói, nền phong cảnh và thanh mô phỏng được bỏ đi. T-Pet chỉ giải mã ảnh của cảnh đang chọn và không cần tải ảnh ngoài khi đổi mẫu.

## Trạng thái và giới hạn

Đây là bản thử nghiệm trên mô phỏng, chưa đo độ mượt hay mức dùng pin trên SE 3 thật. Core Animation chạy chuỗi ảnh ở khoảng 24 khung/giây khi chọn **Bình thường**. Nếu cầu nối không hỗ trợ nhóm hoạt ảnh, gói thử cập nhật ở 10 khung/giây. Gói dùng ảnh tĩnh khi nhận trạng thái nguồn điện thấp và dừng chuyển động khi nhận trạng thái màn hình tắt. Mặc định nhân vật ẩn khi khung Island cao hơn 64 pt.

Nếu không thấy nhân vật, bật **Ghi log chẩn đoán**. Dòng `[T-Pet] waiting for Island` cho biết gói chưa tìm được khung phù hợp. Dòng `window clips pet` cho biết thiếu chỗ bên dưới trong cửa sổ hiển thị. Thử giảm chiều cao và khoảng cách. Nếu cửa sổ Island quá hẹp, T-Pet thử dùng cửa sổ trong suốt cùng cảnh, không nhận chạm. Nếu hệ thống không cho phép, phạm vi di chuyển giới hạn trong cửa sổ hiện có. Gói vẫn cần tìm thấy Island đang hoạt động.

## Tạo lại và kiểm tra

Nếu vừa xuất lại ảnh PNG, có thể cài `npm install --no-save --package-lock=false @gfx/zopfli@1.0.15` và chạy `node pet/compress.mjs` để nén lại trước khi đóng gói. Các ảnh có sẵn trong kho đã được nén. Trình đóng gói kiểm tra dung lượng thực tế của từng tệp JSON trước khi ghi.

Từ thư mục gốc, chạy `node build.mjs` để đóng gói hai mục trong danh mục và `node --test test.mjs pet/test.mjs` để kiểm tra. Node.js 22.15 trở lên hỗ trợ các hàm kiểm tra PNG trong bộ thử nghiệm.

Để tạo lại tám mẫu cũ, chạy `node pet/render.mjs` trước khi đóng gói và `node pet/check-art.mjs` sau khi đóng gói để so từng khung hình với bản gốc. Nếu có dự án hoạt ảnh cục bộ, dùng `node pet/render-goku.mjs ../T-Pet-Goku.html` để xuất lại 5 cảnh Goku. Các lệnh dựng hình cần Playwright và Chrome. Bản dựng thông thường dùng trực tiếp PNG trong `art/`, không cần tệp nguồn Goku. Bộ thử nghiệm kiểm tra cả 600 khung hình Goku, gồm vùng trong suốt dành cho nội dung Island.
