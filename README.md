# Antigravity 3D Mesh Viewer (`.3mf` / `.stl`)

Fast, lightweight, native 3D viewer for **`.3mf`** and **`.stl`** files built for **Google Antigravity** (both **Antigravity IDE** center editor tabs and **Antigravity Plugin / MCP App** side pane & sidebar).

## Features

- **Click-to-open in Center Editor Tab (Antigravity IDE)**: Clicking any `.3mf` or `.stl` file in Explorer opens it directly in the editor tab (`priority: default`), retains camera state across tab switches, and auto-reloads when the file changes on disk.
- **Native Antigravity MCP App Plugin**: Open from the left sidebar (**3D Viewer**), side pane **`+`** menu, or ask the agent to open any `.3mf` / `.stl` file path.
- **Ultra-Fast Custom Zero-DOM Parsers**:
  - **`.stl`**: Binary & ASCII (handles malformed `"solid "` binary headers and trailing padding bytes). Parses 200k triangles in ~20 ms.
  - **`.3mf`**: Standard 3MF + **3MF Production Extension** (Bambu Studio, OrcaSlicer, MakerWorld, PrusaSlicer `p:path` external `.model` parts), XML namespace prefixes, transforms, and base materials/color groups. Filters ZIP entries to only decompress `.model` files (skipping heavy preview PNGs/gcode).
- **Smooth 60 FPS Viewport**:
  - Orbit rotate (left-drag), zoom (scroll), pan (right-drag).
  - Shading modes: `Solid`, `Wire`, `Both`, `X-Ray`, plus `Flat / Smooth` CAD toggle (`N`).
  - **Point-to-Point Measurement (`M`)**: click any 2 surface points for exact 3D distance `d` and `ΔX / ΔY / ΔZ` in `mm`.
  - **Section Cut / Cross-Section (`C`)**: interactive `Z / X / Y` slicing plane with live `mm` readout and `Flip` toggle to inspect internal walls & clearances.
  - **Parts Inspector (`P`)**: list all parts in multi-object `.3mf` files, show/hide individual parts, or click a part to focus.
  - **Volume, PLA Weight & PNG Snapshot**: exact mesh volume (`cm³`), estimated PLA weight (`g`), and 1-click PNG screenshot export.
  - Camera presets: `Iso` (`1`), `Front` (`2`), `Back` (`3`), `Left` (`4`), `Right` (`5`), `Top` (`6`), `Bottom` (`7`), Reset/Fit (`R`/`F`), Auto-rotate (`Space`), Grid (`G`), Axes (`A`).
  - Auto-syncs with Antigravity Light/Dark theme, on-demand rendering (0% idle GPU), and adaptive drag resolution for huge meshes.

---

## Quick Install

### Windows (PowerShell)
```powershell
.\install.ps1
```

### macOS / Linux
```bash
chmod +x install.sh && ./install.sh
```

### Manual Install

1. **Antigravity IDE Center-Tab Extension (`.vsix`)**:
   ```bash
   antigravity-ide --install-extension release/local.mesh-viewer-ide-1.1.1.vsix --force
   ```
   Then restart Antigravity IDE (or press `F1` → `Developer: Reload Window`).

2. **Antigravity MCP App Plugin**:
   Extract `release/mesh-viewer-plugin-1.1.1.zip` to:
   - Windows: `%USERPROFILE%\.gemini\config\plugins\mesh-viewer\`
   - macOS / Linux: `~/.gemini/config/plugins/mesh-viewer/`

   Antigravity discovers the plugin automatically (no restart required).

---

## Development & Building from Source

Requires **Node.js 20+**.

```bash
npm install
npm run build            # Builds dist/app.html (single-file UI) and dist/server.mjs (MCP server)
node scripts/pack-vsix.mjs   # Packages dist/local.mesh-viewer-ide-<version>.vsix
```

Run parser tests & benchmarks:
```bash
node --experimental-strip-types scripts/test-parsers.mjs
```

> **Note for Marketplace Publishing**: Before publishing to Open VSX or VS Code Marketplace, update `"publisher"` in `ide-extension/package.json` from `"local"` to your own publisher ID and re-run `node scripts/pack-vsix.mjs`.

## License

MIT — see [LICENSE](./LICENSE).
