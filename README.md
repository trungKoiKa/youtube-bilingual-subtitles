# Phụ đề song ngữ Anh–Việt cho YouTube

Tiện ích Chrome hiện phụ đề tiếng Anh và tiếng Việt cùng lúc trên video YouTube. Miễn phí, không cần API key.

- Ưu tiên phụ đề tiếng Việt do người dịch; nếu không có thì dùng bản dịch tự động của YouTube.
- Ghép các mảnh phụ đề dịch tự động thành câu, để hai ngôn ngữ hiện và tắt cùng lúc.
- Bật/tắt từng ngôn ngữ và chỉnh cỡ chữ.

## Cài đặt

1. Tải repo này về máy.
2. Mở `chrome://extensions` và bật **Developer mode**.
3. Bấm **Load unpacked** rồi chọn thư mục `extension`.
4. Tải lại trang YouTube và mở một video có phụ đề tiếng Anh.

## Hạn chế

- Chỉ chạy với video có phụ đề tiếng Anh (do người viết hoặc tự động).
- Chưa hỗ trợ Shorts và video nhúng ở trang khác. Chưa thử với livestream.
- YouTube không có API chính thức cho việc này, nên tiện ích có thể hỏng khi trang thay đổi.

## Cấu trúc

| File | Vai trò |
|---|---|
| `extension/page.js` | Chạy trong trang YouTube, tải phụ đề |
| `extension/captions.js` | Phân tích và ghép câu |
| `extension/content.js` | Vẽ phụ đề và đồng bộ với video |
| `extension/popup.*` | Cửa sổ cài đặt |

## Kiểm thử

Cần Node.js 18 trở lên:

```
node --test tests/captions.test.js
```
