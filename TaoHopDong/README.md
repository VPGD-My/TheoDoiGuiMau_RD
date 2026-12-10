# Tạo hợp đồng và phụ lục theo mẫu – Duy Tân Recycling

Công cụ chuyển đổi: đọc file Excel thông tin nhà cung cấp → điền vào mẫu Word → tải hợp đồng và phụ lục về máy.

- **Xử lý hoàn toàn trên trình duyệt của người dùng.** File Excel và văn bản không được gửi lên máy chủ nào, không lưu lại, không có database, không có đăng nhập.
- Trang chặn mọi kết nối mạng ra ngoài (Content-Security-Policy `connect-src 'none'`), nên dữ liệu không thể bị gửi đi kể cả khi có lỗi.
- Toàn bộ app (mẫu Word, file Excel mẫu, font, thư viện) nằm trong **một file `dist/index.html`**.

## 1. Dùng ngay

- Nhấp đúp `dist/index.html` để mở bằng Chrome / Edge / Firefox / Safari bản mới. Không cần Internet, không cần cài gì.
- Hoặc mở link GitHub Pages sau khi đưa lên (mục 3) – dùng được ở bất kỳ đâu có Internet.

Các bước trên app:
1. **Chọn file Excel** (lần đầu: bấm *Tải file Excel mẫu*, nhập dữ liệu, lưu lại).
2. **Chọn công ty (Bên A) và người ký** – người ký có giấy ủy quyền hết hạn hoặc thiếu số/ngày ủy quyền không chọn được.
3. **Chọn nhà cung cấp** – cột *Dữ liệu* báo Đủ / Thiếu; ô tìm kiếm theo mã, tên, MST, chủ hộ.
4. **Hợp đồng và phụ lục** – app tự chọn *Chai/Vảy* và mặt hàng theo Excel; nhập **số hợp đồng** (lấy từ hệ thống QLHĐ), ngày ký, hiệu lực, % tạm ứng (HĐ mua vảy), số phụ lục và tick xác nhận.
5. **Tạo hồ sơ** – 1 văn bản tải về `.docx`, 2 văn bản tải về `.zip`. Nếu còn trường trống, app liệt kê và hỏi trước khi tải; chỗ trống trong văn bản là `…………`.

## 2. File Excel dữ liệu (`mau/Mau_Data_HoSo_NCC.xlsx`)

| Sheet | Nội dung |
|---|---|
| HuongDan | Hướng dẫn nhập |
| CongTy | Công ty nhà mình (Bên A): ĐKDN (lần đầu, lần thay đổi), địa chỉ, MST, kho nhận hàng, hotline, email báo cáo |
| NguoiKy | Người ký của từng công ty: đại diện theo pháp luật hoặc được ủy quyền (số, ngày, hiệu lực, phạm vi giấy ủy quyền) |
| NCC | Mỗi dòng 1 nhà cung cấp. Loại NCC *Doanh nghiệp* / *Hộ kinh doanh* quyết định khối thông tin Bên B trong hợp đồng |

Quy ước: **dòng 1** tên cột, **dòng 2 mã trường (không sửa)**, dữ liệu từ **dòng 3**. Ngày nhập `dd/mm/yyyy`.
Cột *Mặt hàng* chỉ nhận: `Chai PET`, `Vảy PET`, `Vảy HD thổi`.

## 3. Đưa lên GitHub Pages (link dùng ở mọi nơi)

1. Tạo repository trên GitHub, đưa toàn bộ thư mục này lên nhánh `main` (GitHub Desktop: *Add local repository* → *Publish repository*).
2. Vào **Settings → Pages → Build and deployment → Source: GitHub Actions**.
3. Mỗi lần push, GitHub tự chạy `node build.mjs` và cập nhật link dạng `https://<tên-tài-khoản>.github.io/<tên-repo>/` (xem ở tab **Actions** hoặc **Settings → Pages**).

Lưu ý:
- GitHub Pages cho repository **riêng tư (private)** cần gói GitHub trả phí; với gói miễn phí, repository phải để công khai. Mẫu hợp đồng không chứa dữ liệu NCC, nhưng nếu không muốn công khai mẫu, có thể dùng **Cloudflare Pages** (kết nối repository private, Build command: `node build.mjs`, Output directory: `dist`).
- `.gitignore` đã chặn mọi file `.xlsx` trừ file mẫu, để không lỡ đưa dữ liệu NCC thật lên.
- Link công khai: ai có link cũng mở được trang (dữ liệu vẫn chỉ nằm trên máy người dùng). Khi cần giới hạn người truy cập, thêm lớp chặn ở tầng hosting (ví dụ Cloudflare Access), không cần sửa app.

## 4. Cập nhật mẫu hợp đồng / phụ lục

Mẫu nằm trong thư mục `mau/`:

| File | Văn bản |
|---|---|
| `HDNT_MuaChai.docx` | Hợp đồng nguyên tắc mua chai |
| `HDNT_MuaVay.docx` | Hợp đồng nguyên tắc mua vảy |
| `PL01_ChaiPET.docx` | Phụ lục – Tiêu chuẩn chai PET |
| `PL01_VayPET.docx` | Phụ lục – Tiêu chuẩn vảy PET |
| `PL01_VayHDThoi.docx` | Phụ lục – Tiêu chuẩn vảy HD thổi |

Sửa câu chữ trực tiếp trong Word, **giữ nguyên các trường `{{...}}`**, lưu đè, rồi push lên GitHub (hoặc chạy `node build.mjs` để tạo lại `dist/index.html`).

**Thêm mặt hàng mới:** chép file phụ lục vào `mau/`, thêm 1 dòng vào `mat_hang` trong `mau/cau-hinh.json` (tên, nhóm `chai`/`vay`, tên hàng in ở Điều 1, file phụ lục), và thêm tên mặt hàng vào danh sách chọn của cột *Mặt hàng* trong file Excel mẫu.

### Cú pháp trường trong mẫu

| Viết trong Word | Kết quả |
|---|---|
| `{{MST_B}}` | Giá trị cột có mã `MST_B` |
| `{{HO_TEN:UPPER}}` | In hoa |
| `{{NGAY_KY:dd}}` / `{{NGAY_KY:MM}}` / `{{NGAY_KY:yyyy}}` / `{{NGAY_KY:dd/MM/yyyy}}` | Ngày, tháng, năm |
| `{{?MA}}` đặt trong một đoạn | Nếu `MA` trống thì **xóa cả đoạn** |

Mọi mã cột trong Excel (dòng 2) đều dùng được. Các trường app tự tính:

| Trường | Ý nghĩa |
|---|---|
| `SO_HD`, `NGAY_KY`, `HIEU_LUC_DEN`, `TAM_UNG`, `SO_PL` | Nhập trên app |
| `TEN_HANG` | Cột *Tên hàng* của NCC, trống thì lấy tên mặc định của mặt hàng |
| `TD_A`, `TD_B`, `TD_HKD` | “, đăng ký thay đổi lần thứ N ngày dd/mm/yyyy” (trống nếu chưa thay đổi) |
| `FAX_TXT` | “Fax: …” nếu công ty có số fax |
| `IS_DN`, `IS_HKD` | Dùng với `{{?IS_DN}}` / `{{?IS_HKD}}` để giữ khối thông tin đúng loại Bên B |
| `NGUOI_KY_B` | Người ký Bên B (người đại diện DN hoặc chủ hộ) |
| `TEN_CTY_THUONG` | Tên công ty Bên A viết thường chữ cái đầu |
| `SO_UY_QUYEN`, `NGAY_UY_QUYEN` | Trống nếu người ký là đại diện theo pháp luật (dòng ủy quyền tự xóa) |

## 5. Cấu trúc thư mục

```
dist/index.html          App hoàn chỉnh (1 file) – mở là dùng
mau/                     Mẫu Word, file Excel mẫu, cau-hinh.json (danh mục hợp đồng, mặt hàng, giá trị mặc định)
src/engine.js            Đọc Excel, điền mẫu Word (chạy trên trình duyệt)
src/app.js               Giao diện
src/styles.css, fonts.css
vendor/jszip.min.js      Thư viện đọc/ghi file zip (MIT)
build.mjs                Đóng gói thành dist/index.html (Node.js 18+, không cần cài gói)
.github/workflows/       Tự đưa lên GitHub Pages
```
