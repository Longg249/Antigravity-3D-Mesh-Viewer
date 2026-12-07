# Antigravity 3D Mesh Viewer (`.3mf` / `.stl`)

Trình xem mô hình 3D tốc độ cao cho định dạng **`.3mf`** và **`.stl`**, tích hợp trực tiếp vào **Google Antigravity** (hỗ trợ cả **tab giữa của Antigravity IDE** lẫn **Plugin MCP App** trên sidebar / side pane).

---

## Tính năng nổi bật

- **Mở trực tiếp trong tab giữa Antigravity IDE**:
  - Nhấn thẳng vào bất kỳ file `.3mf` hoặc `.stl` nào trong **Explorer**, **cửa sổ Chat**, hoặc `Ctrl+Click` từ **Terminal** là mở ngay trình xem 3D ở tab giữa.
  - Tự động reload model khi file trên ổ cứng thay đổi; giữ nguyên góc xoay khi chuyển qua lại giữa các tab.
- **Tích hợp sẵn Antigravity Plugin (MCP App)**:
  - Mở nhanh từ **Sidebar bên trái** (**3D Viewer**), nút **`+`** ở side pane, hoặc yêu cầu trực tiếp trong khung chat.
  - Hỗ trợ kéo thả (Drag & Drop), chọn file cục bộ và duyệt nhanh thư mục.
- **Tốc độ mở file cực nhanh (Custom Zero-DOM Parser)**:
  - **`.stl`**: Hỗ trợ cả Binary & ASCII (xử lý tốt cả file Binary STL có header `"solid "` hoặc dư byte padding cuối file). Parse 200.000 tam giác chỉ ~20 ms.
  - **`.3mf`**: Hỗ trợ chuẩn 3MF + **3MF Production Extension** (Bambu Studio, OrcaSlicer, MakerWorld, PrusaSlicer với các part rời `p:path`), namespace XML, ma trận biến đổi và bảng màu vật liệu. Tự động lọc ZIP bỏ qua ảnh preview/gcode thừa để mở tức thì.
- **Xoay/zoom mượt 60 FPS**:
  - Render theo nhu cầu (0% GPU khi đứng yên), không dùng `backdrop-filter`, tối ưu backface culling và tự động giảm độ phân giải tạm khi xoay file siêu nặng rồi trả lại nét căng khi thả chuột.
- **Bộ công cụ kiểm tra chuẩn CAD / In 3D**:
  - **Đo khoảng cách 2 điểm (`M`)**: Nhấn 2 điểm bất kỳ trên bề mặt model để xem khoảng cách `d (mm)` kèm `ΔX · ΔY · ΔZ`.
  - **Cắt mặt cắt (`C`)**: Thanh trượt cắt theo trục `Z / X / Y` hiển thị cao độ thực (`mm`) và nút **Flip** lật chiều cắt để soi kết cấu bên trong.
  - **Quản lý chi tiết — Parts (`P`)**: Xem danh sách từng part trong file `.3mf` nhiều chi tiết, ẩn/hiện từng part hoặc nhấn vào để zoom thẳng tới chi tiết đó.
  - **Thống kê thực tế**: Hiển thị kích thước `X × Y × Z (mm)`, thể tích (`cm³`), ước tính trọng lượng nhựa **PLA (`~g`)**, số tam giác, số part và thời gian parse.
  - **Chế độ hiển thị linh hoạt**: `Solid`, `Wire`, `Both`, `X-Ray`, chuyển nhanh **CAD Flat / Smooth (`N`)**, nền **Sáng / Tối (`B`)** và xuất ảnh **PNG**.

---

## Thao tác & Phím tắt

| Thao tác / Phím | Chức năng |
| --- | --- |
| **Chuột trái + kéo** | Xoay mô hình (Orbit) |
| **Cuộn chuột** | Phóng to / Thu nhỏ (Zoom) |
| **Chuột phải + kéo** | Di chuyển khung nhìn (Pan) |
| **`M`** | Bật / tắt đo khoảng cách 2 điểm (Measure) |
| **`C`** | Bật / tắt cắt mặt cắt (Section Cut) |
| **`P`** | Mở / đóng danh sách chi tiết (Parts) |
| **`B`** | Chuyển nền Sáng / Tối (Light / Dark) |
| **`N`** | Chuyển chế độ bóng CAD `Flat` / `Smooth` |
| **`S` / `W` / `X`** | Chế độ `Solid` / `Wireframe` / `X-Ray` |
| **`G` / `A`** | Bật / tắt lưới build plate / trục tọa độ XYZ |
| **`Space`** | Bật / tắt tự động xoay |
| **`R` hoặc `F`** | Căn giữa / Reset góc nhìn |
| **`1` – `7`** | Góc nhìn nhanh: `Iso`, `Front`, `Back`, `Left`, `Right`, `Top`, `Bottom` |
| **`Ctrl + O`** | Mở file `.3mf` / `.stl` từ máy |
| **`Esc`** | Thoát chế độ Đo / Cắt mặt cắt |

---

## Cài đặt nhanh

Tải mã nguồn hoặc bản đóng gói mới nhất tại trang **[GitHub Releases](https://github.com/Longg249/Antigravity-3D-Mesh-Viewer/releases)**.

### Cài 1-click (khuyên dùng)

**Windows (PowerShell):**
```powershell
.\install.ps1
```

**macOS / Linux:**
```bash
chmod +x install.sh && ./install.sh
```

> Sau khi cài xong, tắt mở lại **Antigravity IDE** 1 lần để nạp extension tab giữa.

### Cài thủ công

1. **Extension mở tab giữa cho Antigravity IDE (`.vsix`)**:
   ```bash
   antigravity-ide --install-extension release/local.mesh-viewer-ide-1.1.1.vsix --force
   ```
   Hoặc trong Antigravity IDE: mở mục **Extensions** (`Ctrl+Shift+X`) → biểu tượng `...` → **Install from VSIX...** → chọn file `.vsix` trong thư mục `release/`.

2. **Plugin MCP App cho Antigravity**:
   Giải nén `release/mesh-viewer-plugin-1.1.1.zip` vào thư mục:
   - **Windows**: `%USERPROFILE%\.gemini\config\plugins\mesh-viewer\`
   - **macOS / Linux**: `~/.gemini/config/plugins/mesh-viewer/`

   Antigravity sẽ tự nhận diện plugin ngay mà không cần khởi động lại.

---

## Build từ mã nguồn (dành cho lập trình viên)

Yêu cầu **Node.js 20+**.

```bash
npm install
npm run build                 # Build dist/app.html (single-file UI) và dist/server.mjs (MCP server)
node scripts/pack-vsix.mjs    # Đóng gói file .vsix trong thư mục dist/
```

Chạy bộ test & benchmark parser:
```bash
node --experimental-strip-types scripts/test-parsers.mjs
```

---

## Giấy phép

Phát hành theo giấy phép **MIT** — xem chi tiết tại [LICENSE](./LICENSE).
