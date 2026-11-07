# TrishTEAM Game — hệ sinh thái game riêng

```
game-portal/
  web/                  kho game trên mạng: https://game.trishteam.io.vn
    index.html          trang chọn game
    games.json          danh sách game (thêm game = thêm 1 mục + 1 thư mục con)
    shared/tt.js        module dùng chung cho game mới: đăng nhập S-RETC, lưu game, bảng xếp hạng, hộp thư
    dai-viet-su-ky/     Đại Việt Sử Ký (tên cũ Huyết Khúc Võ Lâm) — nhập vai lịch sử
    nha-hang/           Nhà Hàng Vui Vẻ — mở quán ăn, phố buôn, ghé thăm bạn bè
    noi-hinh/           Nối Hình Tuổi Thơ — nối cặp hình kiểu Pikachu ngày xưa, 4 bộ hình mới
    huyet-khuc-vo-lam/  chỉ còn trang chuyển hướng sang dai-viet-su-ky/ (giữ link cũ, app đã cài)
  desktop/              app máy tính "TrishTEAM Game" (Tauri, kiểu A: mở thẳng kho game trên mạng)
  DEPLOY-GAME.bat       đưa web lên Vercel (dự án riêng, không dính website S-RETC)
  BUILD-DESKTOP.bat     build bộ cài app máy tính (.exe)
```

- Sửa game: sửa file trong `web/` rồi bấm `DEPLOY-GAME.bat`. App máy tính tự thấy bản mới, KHÔNG phải build lại app.
- Chỉ build lại app khi đổi chính cái vỏ app (tên, biểu tượng, kích thước cửa sổ…).
- Mỗi mục trong `games.json`: `id`, `name`, `genre`, `desc`, `url` (thư mục con, có `/` cuối), `icon`, `cover` (ảnh ngang), `status` (`live` hoặc `soon`), `tags`, `accent` (màu nút).
- Tài khoản: Firebase `trishteam-17c2d` (tài khoản S-RETC). Dữ liệu game nằm ở các collection `hk_*` có sẵn rule, KHÔNG cần deploy rule mới:
  - `hk_users/{uid}/saves/{ô}` — lưu game. Game mới dùng tên ô `nhahang-main`, `noihinh-main`.
  - `hk_rooms/{game}-{bảng}/p/{uid}` — bảng xếp hạng / hồ sơ quán công khai (`noihinh-diem`, `nhahang-quan`).
  - `hk_rooms/{game}-in-{uid}/ev/…` — hộp thư (lượt thả tim ở Nhà Hàng Vui Vẻ).
- Game mới: tạo thư mục con có `index.html`, `manifest.json`, `sw.js`, icon; nạp `../shared/tt.js` rồi gọi `TT.init({ game: 'ten' })`, `TT.load('main')`, `TT.save('main', data)`.
