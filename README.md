# T-Glass 0.8.2 cho jinsb

Nguồn này cũng có **[T-Pet 0.3.2](pet/README.md)**, **T-Orbit 0.2.1** và **T-Lumi 0.1.1**.

## Hiệu ứng quanh Dynamic Island

Làm mới **Sources**. Chọn **Update** nếu đã cài gói hoặc **Install** nếu cài lần đầu. Chỉ bật một trong hai gói hiệu ứng để tránh hai lớp chạy chồng nhau, sau đó nhấn **Insert**. Bạn có thể giữ cả hai gói trên máy.

### T-Lumi 0.1.1

Bản 0.1.1 sửa lỗi nạp ảnh của cả ba mẫu. Bản 0.1.0 dùng một ảnh lớn cho mỗi mẫu, vượt giới hạn 256 KiB cho mỗi lần truyền trực tiếp `NSData` trong [Bridge.m của jinsb](https://github.com/34306/jinsb/blob/HEAD/jinsb/Bridge.m#L420-L429). Mỗi mẫu nay dùng bốn ảnh nhỏ trong cùng một khung chuyển động. Chạy `node orbit/verify.mjs` sau khi đóng gói để kiểm tra ảnh và so từng khung với bản 0.1.0.

Chọn **Hoa vũ** để xem hoa hồng và trắng nở theo nhịp, thả cánh trên hai vệt sáng ngắn. **Trăng ngọc** có trăng khuyết vàng, sao và giọt pha lê xanh. **Điệp mộng** có hai đôi bướm xanh tím vỗ cánh xen kẽ những đoạn lượn.

Ba mẫu do dự án tự vẽ. Tham khảo cách thể hiện chuyển động trong [Blooming Sakura của tiopalada](https://opengameart.org/content/spring-vfx-pack), [Butterfly của PixelFx](https://pixelfx.io/effects/critters/butterfly/) và chi tiết trang sức từ [Apart](https://www.apart.pl/bizuteria/naszyjnik-srebrny-z-cyrkonia-ksiezyc-gwiazda/74323). Mỗi vòng gồm 120 khung trong 4 giây ở tốc độ Bình thường. Chạy `node lumi/render.mjs` với Playwright và Chrome để xuất ảnh từ [mã vẽ](lumi/design.js).

### T-Orbit 0.2.1

**Anh đào** dùng lại chính xác hoạt ảnh của 0.1.0 từ [Spring VFX Pack của tiopalada](https://opengameart.org/content/spring-vfx-pack), giấy phép CC0. Còn có **Bướm lam**, **Thiên hà** và **Song tinh**. Nếu tên hiệu ứng đã lưu không còn trong danh sách, gói sẽ dùng Anh đào. Mỗi vòng gồm 120 khung trong 6 giây ở tốc độ Bình thường.

Tải [bản xem trước](orbit/T-Orbit.html) về rồi mở trong trình duyệt. Chạy `node orbit/render.mjs` với Playwright và Chrome để xuất lại ba mẫu, giữ nguyên ảnh Anh đào gốc. Chạy `node build.mjs` để đóng gói.

### Hoạt động trên máy

Cả hai gói đều bám theo Dynamic Island đang bật và có ba tốc độ Êm, Bình thường, Nhanh. Mỗi gói chỉ giải mã ảnh của hiệu ứng đang chọn. Khi mở rộng trình phát, hiệu ứng tạm ẩn và tự hiện lại khi thu nhỏ. Gói chuyển sang ảnh tĩnh khi bật tiết kiệm pin hoặc khi iOS báo nhiệt độ ở mức nghiêm trọng. Phần hiệu ứng vượt mép màn hình sẽ bị cắt.

## T-Glass

T-Glass chỉnh nền và viền Dynamic Island đã bật sẵn trên iPhone SE 3. Gói giữ nguyên trình phát và sóng nhạc do iOS vẽ, không ghi MobileGestalt và không thay đổi DuoBar.

**Bản thử nghiệm** dành cho iOS 27.0.1 (24A446). Đã chạy mô phỏng JavaScript trên gói 0.8.2. Chưa kiểm thử trên SE 3 thật.

Ở 0.8.2, **Viền Transparent**, **Viền Glass Lite** và **Viền Liquid Glass** cho phép chọn kiểu hiệu ứng riêng. Chọn **Mặc định** để dùng kiểu viền đã lưu trước đó. Original tiếp tục dùng kiểu viền mặc định. Màu, độ dày và chu kỳ là các tùy chọn dùng chung.

Khi cửa sổ có nhiều lớp, bản 0.8.1 có thể tháo kính và trả màu nền cũ sau khi chỉ kiểm tra được một phần cây giao diện. 0.8.2 kiểm tra trực tiếp khung Island đã biết có còn gắn vào đúng cửa sổ hay không. Mô phỏng kiểm tra cửa sổ bình thường và cửa sổ có thêm 96 lớp, với các lần chạm cách nhau 10 mili giây và hai giây. Chưa xác định được cấu trúc cửa sổ trên máy gặp lỗi.

Ở bản 0.8.1, khi cửa sổ Island nhận lần chạm đầu hoặc kết thúc cử chỉ, gói chuẩn bị nền và gắn lại kính nếu cần ngay trong lượt xử lý đó. Gói bỏ qua lệnh tô đen, tăng độ đục và hiện lại các nền đã nhận diện khi ba chế độ kính đang bật. Khi bật chẩn đoán, dòng `[T-Glass] touch phase=` cho biết số khung và nhóm nền trước và sau sự kiện, cùng việc gắn lại lớp trang trí. Để đối chiếu trên máy, chọn Liquid Glass, để yên ba giây rồi chạm, sau đó chạm tiếp ngay.

Ở ba chế độ kính, bản 0.8.0 kiểm tra nền trực tiếp khi Island chuyển hoạt động hoặc sắp biến mất. Nếu iOS thay nhóm nền trong cùng một cửa sổ, gói xử lý nhóm mới ngay cả khi trạng thái có nội dung vẫn như cũ. Gói chặn yêu cầu tăng độ đục trên các lớp nền đã xác định và xử lý hiệu ứng đổi độ đục có tên do hệ thống sinh ra. Chế độ Original tiếp tục dùng nền hệ thống.

Thiết kế đối chiếu cách nhận diện nền trong [Mineland](https://github.com/34306/mineland/blob/main/Tweak.xm), [VisibleIsland](https://github.com/ethxnn88/VisibleIsland/blob/main/Tweak.xm) và [TransparentIsland](https://gist.github.com/khanhduytran0/f4b133c715c96a10188012dd953a5f7d). Mô phỏng kiểm tra cả lúc đóng, thay nhóm nền và chuyển giữa hai hoạt động đang hiện. Ảnh chụp chuyển cảnh do iOS tạo bên ngoài cửa sổ Island cần kiểm chứng trên thiết bị.

Bản 0.7.3 giảm việc tra lại cửa sổ khi chuyển ứng dụng và tạm dừng chuyển động của viền khi iOS báo nhiệt độ ở mức nghiêm trọng hoặc tới hạn.

## Thay đổi ở 0.7.2

T-Glass bỏ qua lớp của T-Pet, kiểm tra lại viền khi iOS thay khung, tạm dừng việc tìm cửa sổ định kỳ khi màn hình tắt và tìm lại Island khi màn hình sáng. Nếu iOS gỡ hoạt ảnh viền, gói thử gắn lại bằng Core Animation trước khi dùng bộ hẹn giờ dự phòng.

Khi có thư mục dự án [t-duobar](https://github.com/anhtrangdz/t-duobar) bên cạnh thư mục t-glass, chạy `node check-suite.mjs` trong t-glass để kiểm tra cả ba gói. Mô phỏng dùng chung cửa sổ và danh sách sự kiện, đổi thứ tự khởi chạy hai gói Island, đổi cả bốn chế độ nền và năm cảnh Goku, sau đó thử khóa và mở màn hình. Mô phỏng chưa phản ánh mức RAM hay tốc độ trên máy thật.

## Sửa lỗi hai Island trong Original ở 0.7.1

Khi bật viền, bản 0.7.0 có thể vẽ cả viền của viên nhỏ nằm giữa trình phát nhạc. Bản 0.7.1 so vị trí các khung trong cùng hệ tọa độ. Nếu viên nhỏ nằm lọt giữa khung rộng hơn hoặc sát cạnh trên của trình phát mở rộng, T-Glass tạm bỏ viền phụ và xử lý nền tối trùng ở đó. Khung ngoài vẫn dùng nền, cử chỉ và chuyển động của iOS. Hai hoạt động nằm cạnh nhau vẫn có viền riêng.

Để kiểm tra, chọn **Original → Viền tĩnh** hoặc **RGB**, phát nhạc rồi về màn hình chính. Kiểm tra trình phát nhỏ, nhấn giữ để mở rộng, sau đó thu lại. Khi trình phát biến mất, viên nhỏ phải hiện lại. Nếu iOS vẽ viên đen trong ảnh chụp chuyển cảnh hoặc dùng cấu trúc khác, gói có thể chưa nhận diện được.

## Original có viền trong 0.7.0

Chọn **Nền Island → Original**. Khi chuyển từ chế độ khác, T-Glass gỡ lớp kính và viền riêng, trả màu nền, bóng và nhóm nền cho iOS. Trong Original, gói bỏ qua độ tối kính và các tùy chỉnh nền sóng nhạc, đèn pin.

- **Kiểu viền → Tắt** trả toàn bộ giao diện về iOS.
- **Tĩnh** hoặc **một trong năm hiệu ứng** dùng trực tiếp đường viền của khung bo tròn sẵn có. T-Glass lưu màu và độ dày gốc để trả lại khi bạn tắt viền hoặc đổi chế độ. Không thêm lớp phủ lên Island.
- Muốn viền hiện cả khi dừng nhạc, tắt **Ẩn khi Island trống**.

Nếu khung ngoài phẳng, gói tìm khung con bo tròn cùng kích thước. Khi không tìm được, viền tạm ngưng để tránh xuất hiện viền vuông. Gói không chỉnh bán kính hay mặt nạ của iOS.

## Vệt xám và nền đèn pin trong 0.6.2

Mình đã đối chiếu lại [Mineland 2.1](https://github.com/34306/mineland/blob/2.1/Tweak.xm), [nhánh chính của Mineland](https://github.com/34306/mineland/blob/48327850502f6d81d154f19776b60629434e5640/Tweak.xm) và [ShimaStyle](https://github.com/34306/ShimaStyle/blob/main/Tweak.x) của Huy Nguyễn. Mineland đặt độ đục của nhóm nền chung khi Island sắp hiện. ShimaStyle hỗ trợ thêm nền tùy chỉnh vào khung. Trong các tệp này mình chưa tìm thấy xử lý riêng cho nền đèn pin.

| Tình huống | 0.6.1 | 0.6.2 |
| --- | --- | --- |
| Nền chuyển xám | Chỉ nhận diện màu đen và đen bán trong suốt | Xử lý thêm xám trung tính từ tối đến trung bình trên nền đã nhận diện |
| Màu cũ còn hiện khi chuyển ứng dụng | Tìm hiệu ứng theo tên `backgroundColor` | Kiểm tra thêm thuộc tính mà hiệu ứng đang thay đổi. Giữ nguyên nhóm chuyển động, vị trí và kích thước |
| Đèn pin | Chỉ xử lý nền Island chung | Nhận diện thêm lớp nền riêng theo tên lớp hoặc bộ điều khiển của đèn pin. Giữ biểu tượng, chùm sáng và nút điều khiển |

**Bỏ nền đèn pin** mặc định bật. Khi kiểm tra, chọn **Transparent** và thử cả lúc đèn pin thu nhỏ lẫn mở rộng. Nếu vẫn thấy nền đen, bật **Ghi log chẩn đoán** và xem dòng có `torch=` khi đang bật đèn pin. Tên lớp và cách iOS vẽ đèn pin trên SE 3 còn cần xác nhận. Khi iOS vẽ nền và biểu tượng chung trong một ảnh hoặc khung từ tiến trình khác, gói giữ nguyên nội dung đó.

## Sửa hiện tượng chớp đen trong 0.6.1

[Mineland 2.1 của Huy Nguyễn](https://github.com/34306/mineland/blob/2.1/Tweak.xm) thay đổi độ đục của nhóm nền trực tiếp khi Island sắp xuất hiện. [Ghi chú phát hành](https://github.com/34306/mineland/releases) mô tả việc sửa nháy ở các bản trước và thêm nút trong suốt ở 2.1. Bảng sau đối chiếu mã 2.1 với hai bản T-Glass. Đây là so sánh cách xử lý trong mã, chưa đo trên cùng thiết bị.

| Tình huống | Mineland 2.1 | T-Glass 0.6.0 | T-Glass 0.6.1 |
| --- | --- | --- | --- |
| Nhận diện nền | Đọc trực tiếp trường `_containerBackgroundParent` | Dùng phương thức đọc hoặc nhận diện qua cấu trúc | Thử thêm trường này nếu đúng lớp, đúng khai báo và hệ thống cho phép đọc. Vẫn kiểm tra nhóm có chứa nội dung hay không |
| Island xuất hiện | Chỉnh nhóm nền trong `viewWillAppear:` sau khi iOS xử lý | Chỉnh sau sự kiện hiện cửa sổ | Chuẩn bị nền trước khi hiện lại cửa sổ và kiểm tra lại sau khi iOS vẽ |
| Lớp `_SBGainMapView` đổi khung | Gỡ lớp đó nếu bật tùy chọn ẩn | Theo dõi gắn cửa sổ và đổi trạng thái ẩn | Kiểm tra thêm khi đổi khung, chỉ ẩn lớp trang trí không có con trong cửa sổ Island |
| Màu đen khi đổi bài hoặc chuyển ứng dụng | Chỉnh độ đục của nhóm nền | Một số lượt vẽ liên tiếp chỉ kiểm tra khung ngoài | Kiểm tra cả nền bên trong và nhóm vật liệu. Dừng phần chuyển độ đục của nền và bóng đen kể cả khi giá trị đích đã bằng 0 |

Trong mô phỏng, năm tình huống tái hiện trên gói 0.6.0 đã qua trên 0.6.1. Khi thử trên máy, hãy để trình phát thu nhỏ khoảng 10 giây rồi mở YouTube từ Island, quay lại màn hình chính và so với lúc chạm liên tiếp. Thử **Transparent** với viền **Tắt** trước để tách nền gốc khỏi hiệu ứng viền.

## Chỉnh trực tiếp nền Island

Chọn **Transparent → Kiểu viền → Tắt** để giữ nguyên các thành phần gốc của Island và chỉ làm trong nền. Ở thiết lập này T-Glass không tạo thêm view. iOS tiếp tục điều khiển vị trí, kích thước, bo góc, vùng chạm, chuyển động mở và thu trình phát.

| Chế độ | Nền | Lớp riêng |
| --- | --- | --- |
| **Transparent** | Làm trong nền đen và xám đã nhận diện. Bỏ qua mức độ tối đã lưu. | Chỉ có viền nếu bật |
| **Glass Lite** | Đặt độ tối trực tiếp trên nền gốc. Nếu khung tạm mất cả góc bo và mặt nạ, gói giữ nền trong cho tới khi hình dạng được khôi phục. | Chỉ có viền nếu bật |
| **Liquid Glass** | Làm trong nền gốc, sau đó dùng vật liệu kính UIKit và mức tối đã chọn. Nếu thiếu vật liệu, gói dùng Glass Lite. | Một lớp kính kiêm viền |
| **Original** | Giữ nền iOS, cho phép chỉnh viền gốc | Không |

## Đổi viền và Liquid Glass

- Khi chọn nền, màu hoặc kiểu viền, gói tìm lại Island và áp dụng ngay khi nhận cài đặt. Viền không nhận thao tác chạm. Chỉ Original dùng viền sẵn có của hệ thống.
- Nếu chưa có khung đang hiện, gói thử lại tối đa ba lần trong khoảng một giây. Gói cũng kiểm tra các giá trị cài đặt mỗi giây để nhận thay đổi bị bỏ lỡ và kiểm tra lại cửa sổ sau khi chỉnh. Thời gian phục hồi thực tế phụ thuộc vào lúc jinsb chạy được bộ hẹn giờ.
- Liquid Glass dùng [cấu hình bo góc dạng viên thuốc của UIKit](https://developer.apple.com/documentation/uikit/uicornerconfiguration-c.class/capsuleconfigurationwithmaximumradius%3A) khi có và luôn đặt bán kính trên lớp kính. Lớp này tự giới hạn nội dung theo góc bo, kể cả khi cấu hình góc của khung hệ thống là hình chữ nhật. Gói không đổi góc, kích thước hay vùng chạm của Island gốc.

## Nền Island khi vào ứng dụng nhạc và trở về

- T-Glass chỉnh độ trong suốt của nhóm nền hệ thống khi nhận diện được riêng nhóm đó. Bóng đen, màu nền của khung và lớp phủ lúc chuyển ứng dụng được xử lý riêng. T-Glass không hạ độ sáng của toàn bộ trình phát.
- T-Glass giữ nền đã chỉnh trên cửa sổ còn hiện, ngay cả khi iOS tạm bỏ nó khỏi danh sách. Khi đổi chế độ hoặc chuyển từ trình phát về Island trống, gói không ghi lại màu đen gốc lên khung. Gói lưu trạng thái của tối đa sáu khung vừa rời màn hình để hỗ trợ hoàn tác.
- Sau khi chuyển ứng dụng, gói kiểm tra bổ sung năm lần trong khoảng hai giây. Khi chờ, gói kiểm tra nhóm nền, bóng và lớp màu đã nhận diện mỗi giây. Mỗi 20 giây gói kiểm tra lại nội dung cửa sổ đã biết. Gói tìm lại danh sách cửa sổ khi thiếu sự kiện bố cục, mất khung hoặc chuyển trạng thái.

Để kiểm tra, chọn **Transparent** trên hình nền sáng, phát nhạc rồi về màn hình chính. Chạm một lần lên Island để mở ứng dụng đang phát, sau đó bấm Home để quay lại. Thử lại vài lần, kể cả khi quay lại ngay.

Nếu còn chớp đen, bật **Ghi log chẩn đoán**, thực hiện lại hai thao tác trên và xem các dòng `[T-Glass]`. Các dấu `idle` và `player` tương ứng với lúc hệ thống báo Island trống và có nội dung. Ảnh chụp tạm thời do hệ thống tạo trong lúc chuyển ứng dụng nằm ngoài phần nền mà T-Glass chỉnh sửa.

| Trong log | Ý nghĩa |
| --- | --- |
| `native=1` | Một khung dùng màu nền trực tiếp của iOS. |
| `native=0` | Gói không tô màu khung chính. Ở Original, xem thêm `hosts`, `rims` và `backgrounds` để kiểm tra khung và nền trùng. |
| `rims=0 materials=0` | Không có lớp viền hay lớp vật liệu riêng. |
| `parents` | Số nhóm nền riêng mà T-Glass đã đặt độ đục về 0. |
| `shadows` | Số bóng đen của khung đã được tắt. |
| `torch` | Số lớp có thể là nền đèn pin. Giá trị 0 nghĩa là chưa tìm được lớp phù hợp hoặc công tắc đang tắt. Số dương chưa xác nhận tất cả nền đen đã biến mất. |
| `prefs` | Gói nhận lựa chọn từ jinsb và tìm lại Island. |
| `sync` | Bộ hẹn giờ nhận thấy lựa chọn đã thay đổi và áp dụng lại. |

Chọn **Original** và **Kiểu viền → Tắt** để trả lại màu, viền và bóng ban đầu. Nếu đóng jinsb đột ngột, một số thay đổi có thể còn trên màn hình cho tới khi iOS tạo lại Island.

## Cập nhật

Làm mới **Sources** rồi nhấn **Update** lên **0.8.2**. Nếu phiên đang chạy vẫn giữ bản cũ, đóng và mở lại jinsb một lần để nạp mã mới. Bấm **Insert** và chọn kiểu viền mong muốn. Giữ jinsb chạy nền.

Để cài mới, vào **Sources → +**, dán liên kết sau rồi chọn **T-Glass**.

```text
https://raw.githubusercontent.com/anhtrangdz/t-glass/main/repo.json
```

## Thử màu trước

1. Chọn **Glass Lite**, đặt **Độ tối kính** ở 10–15%.
2. Chọn **Kiểu viền → Tĩnh**, màu **Red**, độ dày **2 pt**, độ đậm **100%**. Đổi sang **Mint** để kiểm tra viền có đổi màu ngay cả khi không phát nhạc.
3. Không chạm Island, chuyển **Nhịp đôi → RGB → Tĩnh**. Thử cả khi phát nhạc và khi Island trống. Chọn **Liquid Glass**, mở rộng rồi thu gọn trình phát để kiểm tra hai đầu của lớp kính.

Các tùy chọn màu, độ dày và chu kỳ dùng lại giá trị đã lưu. Chọn **Tắt** nếu chỉ muốn nền.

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

- Đường viền dùng `borderColor` và `borderWidth` trên khung iOS ở Original hoặc lớp của T-Glass ở các chế độ khác. Khi Island đổi kích thước, UIKit tự co giãn viền. Màu và độ dày được đặt trước khi gắn chuyển động.
- Core Animation chạy hiệu ứng khi jinsb hỗ trợ. Nếu không truyền được giá trị động, gói chuyển sang cập nhật trực tiếp, tối đa 8 lần mỗi giây. Chế độ dự phòng có thể kém mượt hơn.
- Kéo thanh chỉnh cập nhật viền ngay và gom thao tác dựng lại chuyển động. **Tĩnh** với màu cố định và **Tắt** không cần bộ hẹn giờ cho viền. Khi iOS báo nguồn điện thấp hoặc màn hình tắt, gói dừng chuyển động và giữ viền tĩnh.
- **Độ tối kính** áp dụng cho **Glass Lite** và **Liquid Glass**. Mức 0% bỏ màu tối do gói thêm vào.
- **Ẩn khi Island trống** chỉ ẩn phần trang trí của T-Glass khi hệ thống báo không có nội dung. Phần xử lý nền đen quanh sóng nhạc giữ nguyên từ 0.3.0.

## Nếu viền chưa hiện

Thử lại bằng viền **Tĩnh** màu **Red** và tắt **Ẩn khi Island trống**. Nếu có màu nhưng không chuyển động, kiểm tra chế độ nguồn điện thấp. Bật **Ghi log chẩn đoán** rồi đổi kiểu viền để xem các dòng `[T-Glass]`.

- `windows=0` hoặc `hosts=0` cho biết gói chưa tìm thấy cửa sổ hoặc khung nền thích hợp.
- `Core Animation` hoặc `direct` mô tả cách gói yêu cầu hiệu ứng. Log không xác nhận hình ảnh thực tế.
- `Border unavailable` báo lỗi thiết lập viền. `Retrying` báo gói gặp lỗi đọc giao diện và sẽ kiểm tra lại.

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
