# T-Glass cho jinsb

Bản thử nghiệm 0.2.0 dành cho iPhone SE 3 đã có Dynamic Island hệ thống. Gói chỉ chỉnh phần nền hiển thị. Nó không bật Dynamic Island, không ghi MobileGestalt và không thay đổi DuoBar.

**Bản 0.2.0 chưa được kiểm thử trên iPhone thật.** Mục tiêu là iOS 27.0.1 (24A446). Cấu trúc giao diện và khả năng hiển thị vật liệu kính có thể thay đổi giữa các máy.

## Cài và thử

Nếu đã cài 0.1.0, chọn **Original**, làm mới **Sources** rồi chọn **Update** trên T-Glass. Đóng hẳn và mở lại jinsb một lần để nạp script mới, kích hoạt lại như thường lệ rồi chọn **Transparent**. Nếu chưa cài, vào **Sources → +**, dán địa chỉ sau và cài **T-Glass**.

```text
https://raw.githubusercontent.com/anhtrangdz/t-glass/main/repo.json
```

**Gợi ý cho SE 3** — chọn **Transparent**, đặt **Độ tối nền** ở 25–35% và bật **Bỏ nền đen quanh sóng nhạc**. Giữ jinsb chạy nền.

| Chế độ | Hiệu ứng |
| --- | --- |
| Transparent | Nền màu nhẹ. 0% trong suốt hoàn toàn, 80% tối nhất. |
| Glass Lite | Nền màu với viền sáng một pixel, không dùng bộ lọc mờ. |
| Liquid Glass | Dùng vật liệu kính trong của UIKit khi có. Nếu còn đốm đen ở giữa, thử Glass Lite. |
| Original | Hoàn tác các thay đổi của gói. |

Để kiểm tra, mở nhạc trên hình nền sáng, kéo độ tối từ 0% đến 50%, nhấn giữ Island và thu lại vài lần. Quan sát vùng giữa và ô quanh sóng nhạc. Có thể tắt riêng phần sửa nền sóng để đối chiếu. Chuyển sang **Original** hoặc tắt T-Glass trước khi gỡ. Nếu jinsb bị đóng đột ngột, một số màu nền có thể chưa được khôi phục cho tới khi iOS dựng lại giao diện. Nếu cần, tắt gói rồi khởi động lại máy.

## Nếu nền vẫn đen

Bật **Ghi bố cục vào log jinsb** khi đang mở nhạc. Xem các dòng có tiền tố `[T-Glass]`. Chỉ cần chia sẻ những dòng liên quan, tránh gửi toàn bộ log.

- `windows=0` nghĩa là chưa tìm thấy cửa sổ Dynamic Island.
- `hosts=0` nghĩa là chưa tìm thấy khung phù hợp để đặt nền. Thanh độ tối có thể chưa có tác dụng.
- `backgrounds=0` nghĩa là chưa xác định được lớp nền cần loại bỏ. Số lớn hơn 0 là số lớp được xử lý, không bảo đảm có thể nhìn xuyên qua mọi lớp hệ thống.
- `waveViews=0` khi đang phát nhạc và bật tùy chọn sóng nghĩa là gói chưa tìm được phần sóng trong cửa sổ Island. Nếu ô đen nằm trong hình ảnh do tiến trình khác vẽ, gói không thể tách riêng phần đó.
- `Reverted` cho biết gói gặp lỗi và đã thử hoàn tác.

Chẩn đoán bố cục ghi tên lớp và kích thước vào log tại máy. Gói không gửi log ra mạng. Có thể tắt chẩn đoán sau khi thử.

## Cách hoạt động và giới hạn

Gói tìm các lớp nền bên trong `SBSystemApertureWindow`, bao gồm lớp nền nằm ở cửa sổ Island riêng. Cả ba chế độ đều xử lý nền đen trước khi đặt một lớp không nhận chạm phía sau nội dung. Gói nhận diện khung sóng nhạc theo tên lớp MediaControls và tìm nền có kích thước tương ứng, tránh đổi màu vạch sóng và ảnh bìa.

Từ 0.2.0, khi nhận được sự kiện bố cục, gói gom các lần gọi gần nhau, lên lịch cập nhật lần đầu sau 20 ms và kiểm tra lại sau 250 ms. Đây là khoảng hẹn, không phải số đo độ trễ trên máy thật. Khi thiếu sự kiện, gói kiểm tra cửa sổ đã biết mỗi 2 giây. Khi đã có cửa sổ, gói chỉ tìm lại toàn bộ định kỳ sau 20 giây hoặc khi đổi cửa sổ. Thanh độ tối dùng lại lớp hiện có.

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
