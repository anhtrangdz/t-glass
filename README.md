# T-Glass 0.5.0 cho jinsb

T-Glass chỉnh nền và viền Dynamic Island đã bật sẵn trên iPhone SE 3. Bản 0.5.0 ưu tiên dùng khung của iOS để nền và viền đi cùng chuyển động của Island. T-Glass giữ nguyên trình phát và sóng nhạc do iOS vẽ, không ghi MobileGestalt và không thay đổi DuoBar.

**Bản thử nghiệm** dành cho iOS 27.0.1 (24A446). Đã kiểm tra bằng mô phỏng JavaScript. Chưa đo độ mượt hoặc xác nhận hết vệt đen trên SE 3 thật.

## Nền Island khi vào ứng dụng nhạc và trở về

- Với **Glass Lite** và **Transparent**, nếu khung gốc có góc bo sẵn và không có viền riêng, gói đặt màu nền và viền trực tiếp lên khung đó. iOS điều khiển kích thước, vị trí, góc bo và chuyển động mở rộng, thu nhỏ.
- Với **Liquid Glass** hoặc khi khung không phù hợp, T-Glass dùng một lớp con tự co giãn. Nếu UIKit cung cấp cấu hình góc bo của Island, lớp này dùng cùng cấu hình.
- T-Glass chỉnh độ trong suốt của nhóm nền hệ thống khi nhận diện được riêng nhóm đó. Bóng đen, màu nền của khung và lớp phủ lúc chuyển ứng dụng được xử lý riêng. T-Glass không hạ độ sáng của toàn bộ trình phát.
- Khi hai cửa sổ giao nhau, T-Glass trì hoãn việc trả màu đen cho cửa sổ đang mờ đi. Sau lúc đổi ứng dụng, gói kiểm tra lại các lớp đã biết năm lần trong khoảng hai giây rồi dừng. Phần kiểm tra này không quét lại toàn bộ giao diện.

Để kiểm tra, phát nhạc rồi về màn hình chính. Chạm một lần lên Island để mở ứng dụng đang phát, sau đó bấm Home để quay lại. Thử lại vài lần, kể cả khi quay lại ngay. Nếu khó phân biệt nền đen với màu kính đã chọn, thử **Transparent** với **Độ tối nền** ở 0% trên hình nền sáng.

Nếu còn chớp đen, bật **Ghi log chẩn đoán**, thực hiện lại hai thao tác trên và xem các dòng `[T-Glass]`. Các dấu `idle` và `player` tương ứng với lúc hệ thống báo Island trống và có nội dung. Ảnh chụp tạm thời do hệ thống tạo trong lúc chuyển ứng dụng nằm ngoài phần nền mà T-Glass chỉnh sửa.

| Trong log | Ý nghĩa |
| --- | --- |
| `native=1` | Một khung dùng màu và viền trực tiếp của iOS. |
| `native=0` | Gói đang dùng lớp kính riêng hoặc chưa tìm được khung. Kiểm tra thêm `hosts`. |
| `parents` | Số nhóm nền riêng mà T-Glass đã đặt độ đục về 0. |
| `shadows` | Số bóng đen của khung đã được tắt. |

Chọn **Original** để trả lại màu, viền và bóng ban đầu. Nếu đóng jinsb đột ngột, một số thay đổi có thể còn trên màn hình cho tới khi iOS tạo lại Island.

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
- **Glass Lite** và **Transparent** đều dùng màu nền nhẹ theo thanh **Độ tối nền**. Đặt về 0% để bỏ màu nền. **Liquid Glass** dùng vật liệu UIKit nếu có, nếu thiếu thì dùng Glass Lite.
- **Ẩn khi Island trống** chỉ ẩn phần trang trí của T-Glass khi hệ thống báo không có nội dung. Phần xử lý nền đen quanh sóng nhạc giữ nguyên từ 0.3.0.

## Nếu viền chưa hiện

Kiểm tra phiên bản 0.5.0 có mục **Kiểu viền**. Thử lại bằng viền **Tĩnh** màu **Red** và tắt **Ẩn khi Island trống**. Nếu có màu nhưng không chuyển động, kiểm tra chế độ nguồn điện thấp. Bật **Ghi log chẩn đoán** rồi đổi kiểu viền để xem các dòng `[T-Glass]`.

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

- Huy Nguyễn (34306) phát triển [jinsb](https://github.com/34306/jinsb), [mineland](https://github.com/34306/mineland/blob/main/Tweak.xm) và [ShimaStyle](https://github.com/34306/ShimaStyle/blob/main/Tweak.x). Mineland chỉnh độ trong suốt của nhóm nền. ShimaStyle gắn nền tùy chỉnh vào khung Island. T-Glass là gói độc lập viết cho API JavaScript của jinsb.
- Tham khảo bố cục từ [TransparentIsland của khanhduytran0](https://gist.github.com/khanhduytran0/f4b133c715c96a10188012dd953a5f7d), [VisibleIsland](https://github.com/ethxnn88/VisibleIsland) và [DynamicNotLand](https://github.com/verygenericname/DynamicNotLand).
- [Hướng dẫn gói jinsb](https://github.com/34306/jinsb/tree/main/source_template) và [UIGlassEffect của Apple](https://developer.apple.com/documentation/uikit/uiglasseffect).
