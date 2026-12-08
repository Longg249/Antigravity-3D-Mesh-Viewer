<div align="center">

# Antigravity 3D Mesh Viewer

**Blazing-fast, native 3D CAD & Print Inspector for `.3mf`, `.stl`, `.obj`, `.ply`, `.glb`, and `.gltf` right inside Google Antigravity.**

[![Latest Release](https://img.shields.io/github/v/release/Longg249/Antigravity-3D-Mesh-Viewer?style=flat-square&color=3b82f6)](https://github.com/Longg249/Antigravity-3D-Mesh-Viewer/releases)
[![GitHub Stars](https://img.shields.io/github/stars/Longg249/Antigravity-3D-Mesh-Viewer?style=flat-square&color=f59e0b)](https://github.com/Longg249/Antigravity-3D-Mesh-Viewer/stargazers)
[![License: MIT](https://img.shields.io/badge/License-MIT-22c55e?style=flat-square)](./LICENSE)
[![Formats](https://img.shields.io/badge/Formats-3MF%20%7C%20STL%20%7C%20OBJ%20%7C%20PLY%20%7C%20GLB-6366f1?style=flat-square)](#features)

**English** · [Tiếng Việt](./README.vi.md)

</div>

---

<!-- Tip: Drop a 15s demo GIF/video right here (e.g. ![Demo](./assets/demo.gif)) to boost stars! -->

## Why?

Opening a heavy slicer just to check a hole diameter, inspect an overhang, or compare two iterations of a `.3mf` / `.stl` part breaks your flow. **Antigravity 3D Mesh Viewer** opens 3D models **instantly inside your center editor tab** (or Antigravity side pane) — click any file in Explorer, Chat, or Terminal and inspect it at 60 FPS.

## Features

- **Native Center-Tab Editor (Antigravity IDE / VS Code)**:
  - Click any `.3mf`, `.stl`, `.obj`, `.ply`, `.glb`, or `.gltf` in **Explorer**, **Chat links**, or **Terminal (`Ctrl+Click`)** to open directly in the center tab.
  - Auto-reloads when the file changes on disk; preserves camera state when switching tabs.
- **Native Antigravity MCP App Plugin**:
  - Open from the left **Sidebar (`3D Viewer`)**, side pane **`+`** menu, or ask the agent to open a path.
  - Supports Drag & Drop, local file picker, and chunked disk browsing.
- **Zero-DOM Ultra-Fast Parsers**:
  - **`.stl`**: Binary & ASCII (handles malformed `"solid "` binary headers & trailing padding bytes). Parses **200,000 triangles in ~19 ms**.
  - **`.3mf`**: Standard 3MF + **3MF Production Extension** (Bambu Studio, OrcaSlicer, MakerWorld, PrusaSlicer external `p:path` `.model` parts), XML namespaces, transforms, and material color groups. Filters ZIP entries to only decompress `.model` files (skipping heavy preview PNGs & gcode).
  - **`.obj` / `.ply` / `.glb` / `.gltf`**: Built-in support out of the box.
- **60 FPS CAD Viewport**:
  - On-demand rendering (0% idle GPU), opaque WebGL swapchain, hardware backface culling, and adaptive drag resolution for massive meshes.
- **CAD & 3D Printing Inspection Toolkit**:
  - **CAD Sharp Edges (`E`)**: SolidWorks / Fusion-style crease lines (> 25°).
  - **Orthographic / Perspective (`O`)**: Seamless toggle with zero camera jump for distortion-free alignment checks.
  - **2-Point Distance & 3-Point Circle `Ø` (`M`)**: Measure exact 3D distance `d (mm)` + `ΔX · ΔY · ΔZ`, or click 3 points on a hole/arc to compute **diameter `Ø (mm)`** and radius `R`.
  - **Compare / Diff Overlay (`Inspect → Load 2nd`)**: Overlay two model versions in translucent Cyan vs Orange with live `ΔX · ΔY · ΔZ (mm)` deltas.
  - **Overhang Alert (`Inspect`)**: Highlights downward faces exceeding `35° / 45° / 50° / 60°` in red with `%` surface area.
  - **Build Plate Presets (`Inspect`)**: **Bambu A1 / P1S / X1C (256×256)**, **Bambu A1 mini (180×180)**, **Ender 3 / Prusa (220×220)**, **Voron 300** with automatic **Fits ✓ / Exceeds ⚠** check.
  - **3D Dimensioned Bounding Box (`Inspect`)**: Live `X / Y / Z (mm)` labels on all 3 edges.
  - **Mesh Diagnostics (`Inspect → Run Check`)**: Checks watertightness, open boundary edges, non-manifold edges, degenerate triangles, and highlights open edges directly in 3D.
  - **Section Cut (`C`)**: Interactive `Z / X / Y` cross-section slider with live `mm` height and `Flip`.
  - **Parts Inspector (`P`)**: List, show/hide, and focus individual parts in multi-object `.3mf` plates.
  - **HUD & Utilities**: `X × Y × Z (mm)`, volume (`cm³`), estimated **PLA weight (`~g`)**, `Solid / Wire / Both / X-Ray`, `Flat / Smooth` (`N`), **Light / Dark background (`B`)**, and **PNG Snapshot**.

---

## Performance Benchmark

| Test File | Size | Parse Time |
| --- | --- | --- |
| Binary STL (200,000 triangles) | 9.5 MB | **~19 ms** |
| 3MF (200,000 triangles, 13.2 MB XML) | 1.5 MB zip | **~560 ms** |

---

## Controls & Shortcuts

| Control / Key | Action |
| --- | --- |
| **Left-drag / Scroll / Right-drag** | Orbit / Zoom / Pan |
| **`E`** | Toggle CAD Sharp Edges |
| **`O`** | Toggle Orthographic / Perspective camera |
| **`T`** | Toggle **Inspect** drawer (Overhang, Build Plate, Compare, 3D BBox, Mesh Check) |
| **`M`** | Toggle Measure (`2pt Dist` / `3pt Ø`) |
| **`C`** | Toggle Section Cut (`Z / X / Y`) |
| **`P`** | Toggle Parts Inspector |
| **`B`** | Toggle Light / Dark background |
| **`N`** | Toggle CAD `Flat` / `Smooth` shading |
| **`S` / `W` / `X`** | `Solid` / `Wireframe` / `X-Ray` |
| **`G` / `A`** | Toggle Build Grid / XYZ Axes |
| **`Space`** | Toggle Auto-rotate |
| **`R` or `F`** | Fit / Reset camera |
| **`1` – `7`** | Camera presets (`Iso`, `Front`, `Back`, `Left`, `Right`, `Top`, `Bottom`) |
| **`Ctrl + O`** | Open local 3D file |
| **`Esc`** | Exit Measure / Section Cut |

---

## Quick Install

Download the latest release from **[GitHub Releases](https://github.com/Longg249/Antigravity-3D-Mesh-Viewer/releases)** or clone this repo:

### 1-Click Install

**Windows (PowerShell):**
```powershell
.\install.ps1
```

**macOS / Linux:**
```bash
chmod +x install.sh && ./install.sh
```

> Restart **Antigravity IDE** once after installing to activate the center-tab custom editor.

### Manual Install

1. **Antigravity IDE Center-Tab Extension (`.vsix`)**:
   ```bash
   antigravity-ide --install-extension release/local.mesh-viewer-ide-2.0.0.vsix --force
   ```
   Or in IDE: **Extensions** (`Ctrl+Shift+X`) → `...` → **Install from VSIX...**

2. **Antigravity MCP App Plugin**:
   Extract `release/mesh-viewer-plugin-2.0.0.zip` to:
   - **Windows**: `%USERPROFILE%\.gemini\config\plugins\mesh-viewer\`
   - **macOS / Linux**: `~/.gemini/config/plugins/mesh-viewer/`

---

## Build from Source

Requires **Node.js 20+**.

```bash
npm install
npm run build                 # Builds dist/app.html (single-file UI) and dist/server.mjs (MCP server)
node scripts/pack-vsix.mjs    # Packages dist/local.mesh-viewer-ide-<version>.vsix
```

Run parser tests & benchmarks:
```bash
node --experimental-strip-types scripts/test-parsers.mjs
```

## License

MIT — see [LICENSE](./LICENSE).
