# Atlas Đô thị Việt Nam — Trò chơi nhóm

Atlas tương tác về hệ thống đô thị Việt Nam (giai đoạn trước sáp nhập, 63 tỉnh/thành) kèm 4 trò chơi cho sinh viên ngành Đô thị học. Sinh viên quét QR để vào chơi trên điện thoại, không cần tài khoản. Kết quả được lưu vào Google Sheet của giảng viên và hiện trên dashboard.

- `index.html`: trang Atlas và trò chơi. Sinh viên đăng nhập bằng họ tên và MSSV; MSSV có thể gõ tay, quét bằng súng quét mã vạch hoặc quét QR/mã vạch trên thẻ bằng camera.
- `dashboard.html`: trang của giảng viên để tạo phiên chơi, hiện mã QR vào phiên, xem top 3, bảng xếp hạng, kết quả từng câu và xuất CSV.
- `apps-script/Code.gs`: backend lưu kết quả, chạy trên Google Apps Script.
- `data/`: ranh giới tỉnh, huyện và các đô thị (GADM 4.0, đã đơn giản hóa), phân loại đô thị theo danh sách năm 2025.
- `results/export.json`: bản sao lưu kết quả, được GitHub Action cập nhật mỗi giờ. MSSV được che, chỉ giữ 3 số cuối.

## Luật chơi

- Mỗi lượt chơi chọn 1 trong 4 trò: 📍 Tìm đô thị trên bản đồ, 🏷️ Đoán cấp loại đô thị, 🧩 Ai là người lạ?, ⚔️ Đấu tay đôi.
- Một lượt có 10 câu, mỗi câu 30 giây và chỉ được trả lời một lần. Hết giờ mà chưa trả lời thì câu đó tính là sai và trò chơi tự chuyển sang câu tiếp theo.
- Mỗi câu đúng được 1 điểm. Xếp hạng dựa trên lượt chơi tốt nhất của mỗi sinh viên: điểm cao hơn đứng trên, bằng điểm thì ai có tổng thời gian trả lời ít hơn đứng trên. Câu hết giờ tính 30 giây.

## Triển khai (khoảng 15 phút)

### Bước 1. Tạo backend Google Sheet

1. Tạo một Google Sheet mới, đặt tên tùy ý, ví dụ "Atlas — Kết quả trò chơi".
2. Vào **Extensions → Apps Script**, xóa nội dung có sẵn rồi dán toàn bộ file `apps-script/Code.gs`. Bấm **Save**.
3. Vào **Project Settings** (biểu tượng bánh răng), tìm mục **Script properties** và bấm **Add script property**: Property = `TEACHER_PIN`, Value = mã PIN do anh tự đặt. Đây là mật khẩu để vào dashboard.
4. Bấm **Deploy → New deployment**, chọn loại **Web app**:
   - Execute as: **Me**
   - Who has access: **Anyone**
5. Bấm **Deploy** và cấp quyền khi Google hỏi (chọn Advanced → Go to … nếu có cảnh báo). Sao chép **Web app URL**, là URL có đuôi `/exec`.
6. Kiểm tra: mở `URL/exec?action=ping` trên trình duyệt; nếu thấy `{"ok":true,...}` là backend đã chạy.

> Mỗi lần sửa `Code.gs`, cần vào **Deploy → Manage deployments → Edit → Version: New version** thì bản mới mới có hiệu lực. URL vẫn giữ nguyên.

Sau khi cập nhật `Code.gs`, deploy phiên bản mới rồi đăng nhập `dashboard.html` bằng PIN giảng viên. Trong mục **Mật khẩu truy cập trang chơi**, đặt mật khẩu tối thiểu 12 ký tự. Người chơi cần nhập mật khẩu này khi mở `index.html`; quyền truy cập được ghi nhớ trong tab trong 6 giờ. Backend lưu hash có salt, không lưu mật khẩu rõ.

Lưu ý: GitHub Pages vẫn phục vụ HTML, JavaScript và dữ liệu tĩnh công khai. Màn hình mật khẩu kiểm soát việc sử dụng giao diện, nhưng không ngăn người rành kỹ thuật tải trực tiếp các tệp; không dùng cách này để bảo vệ dữ liệu bí mật.

### Bước 2. Kết nối repo với backend

Mở file `assets/config.js` và dán URL `/exec` vào `API_URL`:

```js
window.ATLAS_CONFIG = {
  API_URL: "https://script.google.com/macros/s/XXXX/exec",
  SECONDS_PER_QUESTION: 30
};
```

### Bước 3. Bật GitHub Pages

Vào **Settings → Pages** của repo, ở mục Source chọn **Deploy from a branch**, Branch chọn `main`, thư mục `/ (root)`, rồi bấm **Save**. Sau 1–2 phút trang sẽ chạy ở:

- Trang chơi: `https://marklekhanh-max.github.io/AtlasUrbanVNgame/`
- Dashboard: `https://marklekhanh-max.github.io/AtlasUrbanVNgame/dashboard.html`

### Bước 4 (tùy chọn). Sao lưu kết quả về repo

Vào **Settings → Secrets and variables → Actions → New repository secret** và tạo 2 secret:

- `ATLAS_API_URL`: URL `/exec`
- `ATLAS_PIN`: mã PIN giảng viên

Workflow **Sao lưu kết quả** sẽ chạy mỗi giờ. Có thể chạy tay bằng cách vào tab **Actions → Sao lưu kết quả → Run workflow**.

## Dùng trên lớp

1. Mở `dashboard.html`, nhập PIN, tạo phiên (ví dụ `DTH-L01-T5`). Có thể chọn cho sinh viên tự chọn trò hoặc chỉ định một trò.
2. Bấm **🖥 Chế độ trình chiếu** để chiếu mã QR và bục top 3 lên màn hình.
3. Sinh viên quét QR, nhập họ tên và MSSV, chọn trò rồi chơi. Dashboard tự làm mới mỗi 10 giây.
4. Chơi xong, bấm **⏸ Đóng phiên** để không nhận thêm kết quả, và **⬇ Xuất CSV** nếu cần đưa điểm vào sổ.

## Lưu ý về dữ liệu cá nhân

- Họ tên và MSSV đầy đủ chỉ nằm trong Google Sheet của giảng viên và chỉ xem được trên dashboard sau khi nhập PIN.
- Bản sao lưu `results/export.json` trong repo công khai có ghi họ tên, còn MSSV đã được che. Nếu không muốn công khai họ tên, anh có thể chuyển repo sang chế độ riêng tư (GitHub Pages với repo riêng tư cần gói GitHub Pro) hoặc không bật Bước 4.
- Backend chỉ kiểm tra mã phiên và tính lại điểm từ kết quả từng câu. Đây là trò chơi lớp học, không phải hệ thống thi, nên một người rành kỹ thuật vẫn có thể gửi kết quả giả. Đóng phiên sau khi chơi xong để hạn chế việc này.

## Nguồn dữ liệu

- Ranh giới hành chính: GADM 4.0 (gadm.org), đã đơn giản hóa để hiển thị trên web; các huyện đã lên thị xã và thị xã đã lên thành phố được gán lại thuộc tính.
- Phân loại đô thị: danh sách đô thị các loại năm 2025 (trước sáp nhập) do giảng viên tổng hợp.
- Hoàng Sa, Trường Sa, Côn Đảo không có trong GADM nên được thể hiện bằng nhãn.
