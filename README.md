# T-Glass 0.4.1 cho jinsb

T-Glass chỉnh nền và viền Dynamic Island đã bật sẵn trên iPhone SE 3. Bản này dùng trực tiếp viền của lớp nền Glass Lite cho cả ba kiểu nền. T-Glass giữ nguyên sóng nhạc do iOS vẽ, không ghi MobileGestalt và không thay đổi DuoBar.

**Bản thử nghiệm** dành cho iOS 27.0.1 (24A446). Bản 0.4.1 đã được kiểm tra bằng mô phỏng. Chưa xác nhận trên iPhone thật rằng mọi khung hình chuyển ứng dụng đều hết chớp đen.

## Nền Island khi vào ứng dụng nhạc và trở về

0.4.1 xử lý nền ngay khi Island chuyển giữa trình phát thu gọn và trạng thái trống. Gói theo dõi cả lớp nền được tạo muộn và giữ nền của cửa sổ cũ trong suốt khi chuyển cảnh. Phần sửa này tự hoạt động với cả ba kiểu nền, kể cả khi tắt **Ẩn khi Island trống**. Năm hiệu ứng và các thiết lập đã lưu từ 0.4.0 vẫn giữ nguyên.

Để kiểm tra, phát nhạc rồi về màn hình chính. Chạm một lần lên Island để mở ứng dụng đang phát, sau đó bấm Home để quay lại. Thử lại vài lần, kể cả khi quay lại ngay. Nếu khó phân biệt nền đen với màu kính đã chọn, thử **Transparent** với **Độ tối nền** ở 0% trên hình nền sáng.

Nếu còn chớp đen, bật **Ghi log chẩn đoán**, thực hiện lại hai thao tác trên và xem các dòng `[T-Glass] handoff`. Các dấu `idle` và `player` tương ứng với lúc hệ thống báo Island trống và có nội dung. Ảnh chụp tạm thời do hệ thống tạo trong lúc chuyển ứng dụng nằm ngoài phần nền mà T-Glass chỉnh sửa.

## Cập nhật

Nếu đã dùng T-Glass, chọn **Original**, làm mới **Sources** rồi nhấn **Update**. Đóng hẳn và mở lại jinsb một lần để nạp script mới. Kích hoạt lại như thường lệ và chọn lại kiểu nền bạn đang dùng. Giữ jinsb chạy nền.

Để cài mới, vào **Sources → +**, dán liên kết sau rồi chọn **T-Glass**.

```text
https://raw.githubusercontent.com/anhtrangdz/t-glass/main/repo.json
```

## Thử màu trước

1. Chọn **Glass Lite**, đặt **Độ tối nền** ở 25–30%.
2. Chọn **Kiểu viền → Tĩnh**, màu **Red**, độ dày **2 pt**, độ đậm **100%**. Đổi sang **Mint** để kiểm tra viền có đổi màu ngay cả khi không phát nhạc.
3. Chọn **Nhịp đôi** để thử chuyển động. Mức dùng hằng ngày gợi ý là **1 pt**, **85%**, chu kỳ **4 giây**.

Từ 0.3.0 lên 0.4.0, kiểu viền cũ được thay bằng **Tĩnh**. Các tùy chọn màu, độ dày và chu kỳ dùng lại giá trị đã lưu. Chọn **Tắt** nếu chỉ muốn nền, hoặc **Original** để hoàn tác toàn bộ.

## Năm hiệu ứng

| Kiểu viền | Cách nhận biết |
| --- | --- |
| Nhịp thở | Màu đã chọn sáng và dịu dần |
| Nhịp đôi | Viền nở hai nhịp rồi nghỉ |
| RGB | Toàn bộ viền chuyển qua dải màu rồi trở về màu đã chọn |
| Cực quang | Màu đã chọn hòa qua xanh ngọc, tím và xanh lam với độ sáng thay đổi |
| Gợn sóng | Viền nở nhẹ trong 0,6 giây khi chọn hiệu ứng và mỗi lần chuyển giữa thu gọn và mở rộng |

**Chu kỳ** áp dụng cho bốn hiệu ứng lặp. **Gợn sóng** chỉ chạy một lần mỗi lần đổi trạng thái. Hai kiểu đa sắc đổi màu cả đường viền. **Music Tint** lấy màu của trình phát khi iOS cung cấp được, dùng màu Ice khi thiếu dữ liệu.

## Hiệu năng và tương thích

- Đường viền dùng `borderColor` và `borderWidth` ngay trên nền hiện có. Khi Island đổi kích thước, UIKit tự co giãn viền. Màu và độ dày được đặt trước khi gắn chuyển động.
- Core Animation chạy hiệu ứng khi jinsb hỗ trợ. Nếu không truyền được giá trị động, gói chuyển sang cập nhật trực tiếp, tối đa 8 lần mỗi giây. Chế độ dự phòng có thể kém mượt hơn.
- Kéo thanh chỉnh cập nhật viền ngay và gom thao tác dựng lại chuyển động. **Tĩnh** với màu cố định và **Tắt** không cần bộ hẹn giờ cho viền. Khi iOS báo nguồn điện thấp hoặc màn hình tắt, gói dừng chuyển động và giữ viền tĩnh.
- **Glass Lite** dùng lớp màu nhẹ. **Transparent** ở độ tối 0% cho nền trong suốt. **Liquid Glass** dùng vật liệu UIKit nếu có, nếu thiếu thì dùng Glass Lite.
- **Ẩn khi Island trống** chỉ ẩn phần trang trí của T-Glass khi hệ thống báo không có nội dung. Phần xử lý nền đen quanh sóng nhạc giữ nguyên từ 0.3.0.
- Chọn **Original** hoặc tắt gói trước khi gỡ. Nếu đóng đột ngột, một số màu nền có thể chưa trở về ban đầu cho đến khi iOS dựng lại giao diện.

## Nếu viền chưa hiện

Kiểm tra phiên bản 0.4.1 có mục **Kiểu viền**. Thử lại bằng viền **Tĩnh** màu **Red** và tắt **Ẩn khi Island trống**. Nếu có màu nhưng không chuyển động, kiểm tra chế độ nguồn điện thấp. Bật **Ghi log chẩn đoán** rồi đổi kiểu viền để xem các dòng `[T-Glass]`.

- `windows=0` hoặc `hosts=0` cho biết gói chưa tìm thấy cửa sổ hoặc khung nền thích hợp.
- `Core Animation` hoặc `direct` mô tả cách gói yêu cầu hiệu ứng. Log không xác nhận hình ảnh thực tế.
- `Border unavailable` báo lỗi thiết lập viền. `Reverted` báo gói gặp lỗi và đã thử hoàn tác.

Gói không gửi log ra mạng. Nếu cần gửi phản hồi, chỉ chia sẻ những dòng liên quan tới T-Glass.

## Dựng và kiểm tra

Dùng Node.js 22 và chạy từ thư mục này.

```sh
node build.mjs
node --test test.mjs
```

Bộ kiểm tra dùng chính gói JSON đã đóng gói trong mô hình giao diện JavaScript. Nó kiểm tra mã SHA-256, năm hiệu ứng, đổi màu, chuyển chế độ, cách xử lý khi thiếu API, gom sự kiện và hoàn tác. Các bài kiểm tra chuyển ứng dụng kiểm tra cả hai chiều trước khi hẹn giờ chạy, lúc thay cửa sổ, khi iOS tô đen lại và khi ứng dụng nhạc mở rồi đóng liên tiếp.

## Ghi công

- Huy Nguyễn (34306) phát triển [jinsb](https://github.com/34306/jinsb), [mineland](https://github.com/34306/mineland/releases) và [ShimaStyle](https://github.com/34306/ShimaStyle). T-Glass là gói độc lập, lấy cảm hứng từ cách xử lý nền Island trong hai dự án này.
- Tham khảo bố cục từ [TransparentIsland của khanhduytran0](https://gist.github.com/khanhduytran0/f4b133c715c96a10188012dd953a5f7d), [VisibleIsland](https://github.com/ethxnn88/VisibleIsland) và [DynamicNotLand](https://github.com/verygenericname/DynamicNotLand).
- [Hướng dẫn gói jinsb](https://github.com/34306/jinsb/tree/main/source_template) và [UIGlassEffect của Apple](https://developer.apple.com/documentation/uikit/uiglasseffect).
