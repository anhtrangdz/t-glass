# T-Glass cho jinsb

Bản thử nghiệm 0.1.0 dành cho iPhone SE 3 đã có Dynamic Island hệ thống. Gói chỉ chỉnh phần nền hiển thị. Nó không bật Dynamic Island, không ghi MobileGestalt và không thay đổi DuoBar.

**Chưa kiểm thử trên iPhone thật.** Mục tiêu là iOS 27.0.1 (24A446). Kết quả phụ thuộc vào cách iOS dựng giao diện và khả năng hiển thị hiệu ứng của cửa sổ Island.

## Cài và thử

Trong jinsb, vào **Sources → +**, dán địa chỉ sau và cài **T-Glass**.

```text
https://raw.githubusercontent.com/anhtrangdz/t-glass/main/repo.json
```

1. Giữ jinsb chạy nền. Mở nhạc hoặc hẹn giờ để Island có nội dung. Thử với hình nền sáng có nhiều màu.
2. Trong cài đặt T-Glass, thử **Transparent** trước. Chờ 5 giây, kiểm tra cả lúc thu gọn và khi nhấn giữ để mở rộng.
3. Chuyển sang **Liquid Glass**. Kéo độ tối về 0% để nhìn rõ nền hoặc tăng lên nếu khó đọc chữ. Mặc định là 15%. Khi không tạo được vật liệu kính, gói sẽ thử hiệu ứng mờ của UIKit.
4. Chọn **Original** hoặc tắt T-Glass để khôi phục giao diện trước khi gỡ. Nếu jinsb bị đóng đột ngột, một số màu nền có thể chưa trở về ban đầu cho đến khi iOS tạo lại giao diện. Nếu cần, tắt gói rồi khởi động lại máy.

## Nếu nền vẫn đen

Bật **Ghi bố cục vào log jinsb** khi đang mở nhạc. Xem các dòng có tiền tố `[T-Glass]`. Chỉ cần chia sẻ những dòng liên quan, tránh gửi toàn bộ log.

- `windows=0` nghĩa là chưa tìm thấy cửa sổ Dynamic Island.
- `hosts=0` nghĩa là chưa tìm thấy khung phù hợp để đặt kính. Thử **Transparent**.
- `backgrounds=0` nghĩa là chưa xác định được lớp nền cần loại bỏ. Số lớn hơn 0 là số lớp được xử lý, không bảo đảm có thể nhìn xuyên qua mọi lớp hệ thống.
- `Blur` cho biết đang dùng hiệu ứng mờ dự phòng. `Reverted` cho biết gói gặp lỗi và đã thử hoàn tác.

Chẩn đoán bố cục ghi tên lớp và kích thước vào log tại máy. Gói không gửi log ra mạng. Có thể tắt chẩn đoán sau khi thử.

## Cách hoạt động và giới hạn

Script dùng API giao diện của jinsb để nhận biết các lớp nền bên trong `SBSystemApertureWindow`. Gói đặt một `UIVisualEffectView` không nhận chạm sau nội dung của khung Island. Gói không thay đổi độ trong của toàn bộ cửa sổ. Những lớp nền được nhận biết theo tên, cấu trúc hoặc khung hình. Khi cấu trúc lạ, nền đen có thể vẫn còn. Chuyển cảnh nhanh có thể mất một chu kỳ cập nhật để theo kịp.

Các lớp ẩn và lớp kính có đăng ký khôi phục qua `whenGone`. Riêng màu nền đen được vẽ trực tiếp trên khung được lưu trong phiên và phục hồi qua **Original** hoặc công tắc của gói. Bản này không chỉnh phần cứng camera trên iPhone có lỗ khoét màn hình.

## Dựng và kiểm tra

Dùng Node.js 22, không cần cài thư viện. Chạy trong thư mục này.

```sh
node build.mjs
node --test test.mjs
```

Các bài kiểm tra chạy gói JSON đã đóng gói trong mô hình JavaScript giả lập cây giao diện. Chúng kiểm tra mã SHA-256, chuyển chế độ, thay đổi kích thước, hoàn tác và xử lý bố cục lạ. Cần dùng iPhone để đánh giá hình ảnh thật và phản hồi khi chạm.

## Ghi công

- Huy Nguyễn (34306) phát triển [jinsb](https://github.com/34306/jinsb), [mineland](https://github.com/34306/mineland/releases) và [ShimaStyle](https://github.com/34306/ShimaStyle). T-Glass là gói độc lập, lấy cảm hứng từ cách xử lý nền Island trong hai dự án này.
- Tham khảo bố cục từ [TransparentIsland của khanhduytran0](https://gist.github.com/khanhduytran0/f4b133c715c96a10188012dd953a5f7d), [VisibleIsland](https://github.com/ethxnn88/VisibleIsland) và [DynamicNotLand](https://github.com/verygenericname/DynamicNotLand).
- [Hướng dẫn gói jinsb](https://github.com/34306/jinsb/tree/main/source_template) và [UIGlassEffect của Apple](https://developer.apple.com/documentation/uikit/uiglasseffect).
