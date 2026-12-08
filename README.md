# Antigravity 3D Mesh Viewer (`.3mf` / `.stl` / `.obj` / `.ply` / `.glb`)

Trình xem & kiểm tra mô hình 3D chuẩn CAD / In 3D tốc độ cao cho các định dạng **`.3mf`, `.stl`, `.obj`, `.ply`, `.glb`, `.gltf`**, tích hợp trực tiếp vào **Google Antigravity** (hỗ trợ cả **tab giữa của Antigravity IDE** lẫn **Plugin MCP App** trên sidebar / side pane).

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
- **Bộ công cụ kiểm tra chuẩn CAD / In 3D (v2.0.0)**:
  - **Vẽ cạnh sắc chuẩn CAD (`E`)**: Tô đường viền góc cạnh sắc (> 25°) lên bề mặt khối giống SolidWorks / Fusion 360.
  - **Chiếu song song Orthographic (`O`)**: Chuyển mượt giữa *Perspective* và *Orthographic* (không méo phối cảnh).
  - **Đo khoảng cách 2 điểm & Đường kính lỗ 3 điểm (`M`)**: Hỗ trợ cả đo khoảng cách `d (mm)` (`ΔX · ΔY · ΔZ`) lẫn chấm 3 điểm trên miệng lỗ để tính **đường kính `Ø (mm)`** và bán kính `R`.
  - **So sánh 2 file chồng lên nhau (`Inspect → Compare Overlay`)**: Tải thêm file bản cũ/bản mới để chồng 2 màu (Cyan vs Orange bán trong suốt) kèm chênh lệch `ΔX · ΔY · ΔZ (mm)`.
  - **Phân tích in 3D (`Inspect`)**:
    - **Overhang Alert**: Tự tô đỏ các vùng nghiêng quá ngưỡng (`35° / 45° / 50° / 60°`) cần support và báo `%` diện tích.
    - **Khung bàn in**: Chọn sẵn **Bambu A1 / P1S / X1C (256×256)**, **Bambu A1 mini (180×180)**, **Ender 3 / Prusa (220×220)**, **Voron 300** và tự cảnh báo nếu model vượt khổ.
    - **3D Dimensioned Bounding Box**: Khung bao quanh kèm nhãn kích thước `X / Y / Z (mm)` trực tiếp trên 3 cạnh.
    - **Mesh Diagnostics**: Kiểm tra độ kín nước (Watertight), cạnh hở (Open edges), cạnh Non-manifold và tô đỏ vị trí lỗi trực tiếp trên model.
  - **Cắt mặt cắt (`C`)**: Thanh trượt cắt theo trục `Z / X / Y` hiển thị cao độ thực (`mm`) và nút **Flip** lật chiều cắt.
  - **Quản lý chi tiết — Parts (`P`)**: Xem danh sách từng part trong file `.3mf`, ẩn/hiện từng part hoặc nhấn vào để zoom thẳng tới chi tiết đó.
  - **Thống kê thực tế**: Kích thước `X × Y × Z (mm)`, thể tích (`cm³`), trọng lượng nhựa **PLA (`~g`)**, số tam giác, số part và thời gian parse.
  - **Chế độ hiển thị linh hoạt**: `Solid`, `Wire`, `Both`, `X-Ray`, chuyển nhanh **CAD Flat / Smooth (`N`)**, nền **Sáng / Tối (`B`)** và xuất ảnh **PNG**.

---

## Thao tác & Phím tắt

| Thao tác / Phím | Chức năng |
| --- | --- |
| **Chuột trái + kéo** | Xoay mô hình (Orbit) |
| **Cuộn chuột** | Phóng to / Thu nhỏ (Zoom) |
| **Chuột phải + kéo** | Di chuyển khung nhìn (Pan) |
| **`E`** | Bật / tắt vẽ cạnh sắc chuẩn CAD (Sharp Edges) |
| **`O`** | Chuyển chế độ camera Orthographic / Perspective |
| **`T`** | Mở / đóng bảng **Inspect** (Overhang, Bàn in, So sánh, BBox 3D, Mesh Check) |
| **`M`** | Bật / tắt đo khoảng cách 2 điểm & đường kính lỗ `Ø` 3 điểm |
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
   antigravity-ide --install-extension release/local.mesh-viewer-ide-2.0.0.vsix --force
   ```
   Hoặc trong Antigravity IDE: mở mục **Extensions** (`Ctrl+Shift+X`) → biểu tượng `...` → **Install from VSIX...** → chọn file `.vsix` trong thư mục `release/`.

2. **Plugin MCP App cho Antigravity**:
   Giải nén `release/mesh-viewer-plugin-2.0.0.zip` vào thư mục:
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
