import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import {
  App,
  applyDocumentTheme,
  applyHostStyleVariables,
} from '@modelcontextprotocol/ext-apps';
import { parseSTL, parse3MF } from './parsers';

type ShadingMode = 'solid' | 'wireframe' | 'both' | 'xray';
type CameraPreset = 'iso' | 'front' | 'back' | 'left' | 'right' | 'top' | 'bottom';

interface QuickDir {
  label: string;
  path: string;
}

interface InitialPayload {
  initialFile?: string | null;
  initialDir?: string | null;
  quickDirs?: QuickDir[];
  error?: string | null;
}

interface ReadChunkPayload {
  path: string;
  name: string;
  ext: string;
  totalSize: number;
  offset: number;
  length: number;
  hasMore: boolean;
  base64: string;
}

interface ListDirPayload {
  isFile?: boolean;
  filePath?: string;
  dir: string;
  parentDir: string | null;
  dirs: Array<{ name: string; path: string }>;
  files: Array<{ name: string; path: string; ext: string; size: number }>;
}

// DOM Elements
const viewport = document.getElementById('viewport')!;
const fileInput = document.getElementById('file-input') as HTMLInputElement;
const btnOpen = document.getElementById('btn-open')!;
const btnBrowse = document.getElementById('btn-browse')!;
const btnEmptyOpen = document.getElementById('btn-empty-open')!;
const btnEmptyBrowse = document.getElementById('btn-empty-browse')!;
const btnCloseBrowser = document.getElementById('btn-close-browser')!;
const btnGrid = document.getElementById('btn-grid')!;
const btnAxes = document.getElementById('btn-axes')!;
const btnSpin = document.getElementById('btn-spin')!;
const btnFit = document.getElementById('btn-fit')!;
const fileExtEl = document.getElementById('file-ext')!;
const fileNameEl = document.getElementById('file-name')!;
const filePillEl = document.getElementById('file-pill')!;
const browserPanel = document.getElementById('browser-panel')!;
const pathForm = document.getElementById('path-form') as HTMLFormElement;
const pathInput = document.getElementById('path-input') as HTMLInputElement;
const quickDirsEl = document.getElementById('quick-dirs')!;
const fileListEl = document.getElementById('file-list')!;
const emptyState = document.getElementById('empty-state')!;
const dropOverlay = document.getElementById('drop-overlay')!;
const loadingOverlay = document.getElementById('loading-overlay')!;
const loadingText = document.getElementById('loading-text')!;
const toastEl = document.getElementById('toast')!;
const hudStats = document.getElementById('hud-stats')!;
const statSize = document.getElementById('stat-size')!;
const statTris = document.getElementById('stat-tris')!;
const statParts = document.getElementById('stat-parts')!;
const statFile = document.getElementById('stat-file')!;

// Three.js Scene Setup (opaque canvas = direct GPU presentation, no compositor alpha blend)
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x111318);

const camera = new THREE.PerspectiveCamera(
  35,
  Math.max(1, viewport.clientWidth) / Math.max(1, viewport.clientHeight),
  0.01,
  100000,
);
camera.position.set(140, 110, 140);
scene.add(camera);

const basePixelRatio = Math.min(window.devicePixelRatio || 1, 1.5);

const renderer = new THREE.WebGLRenderer({
  antialias: true,
  alpha: false,
  powerPreference: 'high-performance',
  stencil: false,
});
renderer.setPixelRatio(basePixelRatio);
renderer.setSize(viewport.clientWidth, viewport.clientHeight);
renderer.toneMapping = THREE.NoToneMapping;
renderer.outputColorSpace = THREE.SRGBColorSpace;
viewport.appendChild(renderer.domElement);

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.16;
controls.rotateSpeed = 0.9;
controls.zoomSpeed = 1.2;
controls.panSpeed = 0.9;
controls.screenSpacePanning = true;
controls.autoRotate = false;
controls.autoRotateSpeed = 1.6;

// Fast 2-light CAD setup (Hemisphere + camera-mounted key light: crisp from every orbit angle)
const hemiLight = new THREE.HemisphereLight(0xf8fafc, 0x334155, 0.95);
hemiLight.position.set(0, 200, 0);
scene.add(hemiLight);

const keyLight = new THREE.DirectionalLight(0xffffff, 1.15);
keyLight.position.set(80, 120, 140);
camera.add(keyLight);

// Grid & Axes helpers
let gridHelper = new THREE.GridHelper(220, 22, 0x3b82f6, 0x334155);
(gridHelper.material as THREE.Material).transparent = true;
(gridHelper.material as THREE.Material).opacity = 0.35;
scene.add(gridHelper);

const axesHelper = new THREE.AxesHelper(60);
scene.add(axesHelper);

// State
let currentModelRoot: THREE.Group | null = null;
let currentBounds = new THREE.Box3();
let currentShading: ShadingMode = 'solid';
let isLightTheme = false;
let currentDir: string | null = null;
let mcpConnected = false;
let toastTimer: number | null = null;

// Stored original materials per mesh so switching shading modes preserves .3mf colors
const originalMaterials = new WeakMap<THREE.Mesh, THREE.Material | THREE.Material[]>();
const wireOverlays: THREE.LineSegments[] = [];

function showToast(message: string, durationMs = 4200) {
  toastEl.textContent = message;
  toastEl.classList.remove('hidden');
  if (toastTimer !== null) window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => {
    toastEl.classList.add('hidden');
    toastTimer = null;
  }, durationMs);
}

function setLoading(active: boolean, text = 'Loading model...') {
  loadingText.textContent = text;
  loadingOverlay.classList.toggle('hidden', !active);
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function updateThemeColors(theme?: string) {
  isLightTheme = theme === 'light';
  document.documentElement.setAttribute('data-theme', isLightTheme ? 'light' : 'dark');
  scene.background = new THREE.Color(isLightTheme ? 0xf4f6f9 : 0x111318);
  const mainColor = isLightTheme ? 0x2563eb : 0x3b82f6;
  const subColor = isLightTheme ? 0xcbd5e1 : 0x334155;
  const visible = gridHelper.visible;
  const pos = gridHelper.position.clone();
  const scale = gridHelper.scale.clone();
  scene.remove(gridHelper);
  gridHelper.dispose();
  gridHelper = new THREE.GridHelper(220, 22, mainColor, subColor);
  (gridHelper.material as THREE.Material).transparent = true;
  (gridHelper.material as THREE.Material).opacity = isLightTheme ? 0.55 : 0.35;
  gridHelper.visible = visible;
  gridHelper.position.copy(pos);
  gridHelper.scale.copy(scale);
  scene.add(gridHelper);
  requestRender();
}

function defaultMeshMaterial(color = 0x5b9bd5): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color,
    roughness: 0.42,
    metalness: 0.12,
    side: THREE.DoubleSide,
  });
}

function disposeCurrentModel() {
  if (!currentModelRoot) return;
  for (const overlay of wireOverlays) {
    overlay.geometry.dispose();
    (overlay.material as THREE.Material).dispose();
  }
  wireOverlays.length = 0;

  currentModelRoot.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh) {
      const mesh = obj as THREE.Mesh;
      mesh.geometry?.dispose();
      const orig = originalMaterials.get(mesh);
      const mats = Array.isArray(orig) ? orig : orig ? [orig] : [];
      for (const m of mats) m.dispose();
      const cur = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const m of cur) {
        if (!mats.includes(m)) m.dispose();
      }
    }
  });

  scene.remove(currentModelRoot);
  currentModelRoot = null;
}

function applyShadingMode(mode: ShadingMode) {
  currentShading = mode;
  document.querySelectorAll('.seg-btn').forEach((btn) => {
    btn.classList.toggle('active', (btn as HTMLElement).dataset.mode === mode);
  });

  if (!currentModelRoot) return;

  // Clear old wire overlays
  for (const overlay of wireOverlays) {
    overlay.parent?.remove(overlay);
    overlay.geometry.dispose();
    (overlay.material as THREE.Material).dispose();
  }
  wireOverlays.length = 0;

  currentModelRoot.traverse((obj) => {
    if (!(obj as THREE.Mesh).isMesh) return;
    const mesh = obj as THREE.Mesh;
    const orig = originalMaterials.get(mesh);
    if (!orig) return;

    if (mode === 'solid' || mode === 'both') {
      mesh.material = orig;
      const list = Array.isArray(orig) ? orig : [orig];
      for (const m of list) {
        if ('wireframe' in m) (m as THREE.MeshStandardMaterial).wireframe = false;
        m.transparent = false;
        m.opacity = 1;
        m.depthWrite = true;
      }
      if (mode === 'both') {
        const wireGeo = new THREE.WireframeGeometry(mesh.geometry);
        const wireMat = new THREE.LineBasicMaterial({
          color: isLightTheme ? 0x0f172a : 0xe2e8f0,
          transparent: true,
          opacity: 0.25,
        });
        const lines = new THREE.LineSegments(wireGeo, wireMat);
        mesh.add(lines);
        wireOverlays.push(lines);
      }
    } else if (mode === 'wireframe') {
      mesh.material = new THREE.MeshBasicMaterial({
        color: isLightTheme ? 0x2563eb : 0x60a5fa,
        wireframe: true,
      });
    } else if (mode === 'xray') {
      mesh.material = new THREE.MeshPhongMaterial({
        color: isLightTheme ? 0x2563eb : 0x38bdf8,
        specular: 0x222222,
        shininess: 25,
        flatShading: true,
        transparent: true,
        opacity: 0.32,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
    }
  });
  requestRender();
}

function fitCameraToModel(preset: CameraPreset = 'iso') {
  if (!currentModelRoot || currentBounds.isEmpty()) return;

  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  currentBounds.getSize(size);
  currentBounds.getCenter(center);

  const maxDim = Math.max(size.x, size.y, size.z, 1);
  const fov = (camera.fov * Math.PI) / 180;
  const dist = (maxDim / (2 * Math.tan(fov / 2))) * 1.55;

  const dir = new THREE.Vector3();
  switch (preset) {
    case 'front':
      dir.set(0, 0, 1);
      break;
    case 'back':
      dir.set(0, 0, -1);
      break;
    case 'left':
      dir.set(-1, 0, 0);
      break;
    case 'right':
      dir.set(1, 0, 0);
      break;
    case 'top':
      dir.set(0, 1, 0.001);
      break;
    case 'bottom':
      dir.set(0, -1, 0.001);
      break;
    case 'iso':
    default:
      dir.set(0.8, 0.65, 0.85);
      break;
  }
  dir.normalize();

  camera.near = Math.max(0.01, maxDim / 2000);
  camera.far = Math.max(2000, maxDim * 50);
  camera.updateProjectionMatrix();

  camera.position.copy(center).addScaledVector(dir, dist);
  controls.target.copy(center);
  controls.minDistance = maxDim * 0.08;
  controls.maxDistance = maxDim * 18;
  controls.update();
}

function loadMeshFromBuffer(buffer: ArrayBuffer, fileName: string, fileSize: number) {
  const t0 = performance.now();
  const ext = fileName.split('.').pop()?.toLowerCase() || '';
  if (ext !== 'stl' && ext !== '3mf') {
    showToast(`Unsupported file format ".${ext}". Please open a .stl or .3mf file.`);
    return;
  }

  disposeCurrentModel();

  const rawGroup: THREE.Group = ext === 'stl' ? parseSTL(buffer) : parse3MF(buffer);

  // Normalize materials and count geometry stats
  let triangles = 0;
  let parts = 0;

  rawGroup.traverse((obj) => {
    if (!(obj as THREE.Mesh).isMesh) return;
    const mesh = obj as THREE.Mesh;
    const geo = mesh.geometry;
    if (!geo || !geo.attributes.position || geo.attributes.position.count === 0) return;

    parts++;
    if (!geo.attributes.normal) {
      geo.computeVertexNormals();
    }
    triangles += geo.index ? geo.index.count / 3 : geo.attributes.position.count / 3;
    originalMaterials.set(mesh, mesh.material);
  });

  if (parts === 0) {
    showToast(`No 3D mesh geometry found in ${fileName}.`);
    return;
  }

  // Measure original Z-up dimensions (mm) before rotating to Three.js Y-up
  const rawBox = new THREE.Box3().setFromObject(rawGroup);
  const rawSize = new THREE.Vector3();
  rawBox.getSize(rawSize);

  // Wrap in root group rotated -90 deg X so Z-up STL/3MF sits upright on XZ build plate
  const root = new THREE.Group();
  root.add(rawGroup);
  rawGroup.rotation.x = -Math.PI / 2;
  root.updateMatrixWorld(true);

  const box = new THREE.Box3().setFromObject(root);
  const center = new THREE.Vector3();
  box.getCenter(center);

  // Center X/Z at origin and rest bottom on Y=0
  rawGroup.position.set(-center.x, -box.min.y, -center.z);
  root.updateMatrixWorld(true);

  // Freeze static transforms so Three.js doesn't recompute matrices every frame
  root.traverse((o) => {
    o.matrixAutoUpdate = false;
    o.updateMatrix();
  });

  currentModelRoot = root;
  scene.add(root);
  currentBounds = new THREE.Box3().setFromObject(root);

  // Scale grid & axes to match model scale
  const maxDim = Math.max(rawSize.x, rawSize.y, rawSize.z, 10);
  const gridScale = Math.max(0.25, (maxDim * 2.4) / 220);
  gridHelper.scale.set(gridScale, 1, gridScale);
  axesHelper.scale.setScalar(Math.max(0.2, (maxDim * 0.45) / 60));

  applyShadingMode(currentShading);
  fitCameraToModel('iso');
  requestRender();

  const elapsedMs = Math.max(1, Math.round(performance.now() - t0));

  // Update UI
  emptyState.classList.add('hidden');
  hudStats.classList.remove('hidden');
  fileExtEl.textContent = ext.toUpperCase();
  fileNameEl.textContent = fileName;
  filePillEl.title = fileName;
  statSize.textContent = `${rawSize.x.toFixed(1)} × ${rawSize.y.toFixed(1)} × ${rawSize.z.toFixed(1)}`;
  statTris.textContent = Math.round(triangles).toLocaleString();
  statParts.textContent = String(parts);
  statFile.textContent = `${formatBytes(fileSize)} · ${elapsedMs}ms`;
}

async function loadLocalBrowserFile(file: File) {
  setLoading(true, `Loading ${file.name}...`);
  try {
    const buffer = await file.arrayBuffer();
    loadMeshFromBuffer(buffer, file.name, file.size);
  } catch (err) {
    showToast(`Failed to load ${file.name}: ${err instanceof Error ? err.message : String(err)}`);
  } finally {
    setLoading(false);
  }
}

// Base64 decode helper
function base64ToUint8Array(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    out[i] = bin.charCodeAt(i);
  }
  return out;
}

// MCP App SDK setup
const app = new App({ name: '3D Mesh Viewer', version: '1.0.0' }, {});

async function loadFromDiskViaMcp(filePath: string) {
  if (!mcpConnected) {
    showToast('MCP server connection not ready yet.');
    return;
  }
  setLoading(true, `Reading ${filePath.split(/[\\/]/).pop() || filePath}...`);
  try {
    const chunks: Uint8Array[] = [];
    let offset = 0;
    let totalSize = 0;
    let fileName = filePath.split(/[\\/]/).pop() || 'model';

    while (true) {
      const res = await app.callServerTool({
        name: 'app_read_mesh_file',
        arguments: { path: filePath, offset },
      });
      if (res.isError) {
        const errText =
          (res.content?.[0] && 'text' in res.content[0] ? res.content[0].text : null) ||
          'Failed to read file';
        throw new Error(errText);
      }
      const data = res.structuredContent as unknown as ReadChunkPayload;
      if (!data || typeof data.base64 !== 'string') {
        throw new Error('Unexpected response from server.');
      }
      fileName = data.name;
      totalSize = data.totalSize;
      if (data.length > 0) {
        chunks.push(base64ToUint8Array(data.base64));
      }
      offset += data.length;
      if (totalSize > 0) {
        const pct = Math.min(100, Math.round((offset / totalSize) * 100));
        setLoading(true, `Reading ${fileName} (${pct}%)...`);
      }
      if (!data.hasMore || data.length === 0) break;
    }

    const merged = new Uint8Array(offset);
    let pos = 0;
    for (const c of chunks) {
      merged.set(c, pos);
      pos += c.length;
    }

    setLoading(true, `Parsing ${fileName}...`);
    await new Promise((r) => requestAnimationFrame(r));
    loadMeshFromBuffer(merged.buffer, fileName, totalSize);
    browserPanel.classList.add('hidden');
  } catch (err) {
    showToast(err instanceof Error ? err.message : String(err));
  } finally {
    setLoading(false);
  }
}

async function browseDirViaMcp(dirPath: string) {
  if (!mcpConnected) return;
  fileListEl.innerHTML = '<div class="empty-list">Loading...</div>';
  try {
    const res = await app.callServerTool({
      name: 'app_list_mesh_files',
      arguments: { dir: dirPath },
    });
    if (res.isError) {
      const errText =
        (res.content?.[0] && 'text' in res.content[0] ? res.content[0].text : null) ||
        'Cannot open path';
      fileListEl.innerHTML = `<div class="empty-list">${errText}</div>`;
      return;
    }
    const data = res.structuredContent as unknown as ListDirPayload;
    if (data.isFile && data.filePath) {
      await loadFromDiskViaMcp(data.filePath);
      return;
    }

    currentDir = data.dir;
    pathInput.value = data.dir;
    fileListEl.innerHTML = '';

    if (data.parentDir) {
      const upBtn = document.createElement('button');
      upBtn.className = 'file-item';
      upBtn.innerHTML = `<span class="file-item-name">📁 ..</span><span class="file-item-meta">Up</span>`;
      upBtn.addEventListener('click', () => browseDirViaMcp(data.parentDir!));
      fileListEl.appendChild(upBtn);
    }

    for (const f of data.files) {
      const btn = document.createElement('button');
      btn.className = 'file-item';
      btn.innerHTML = `<span class="file-item-name">🧊 ${f.name}</span><span class="file-item-meta">${f.ext.toUpperCase()} · ${formatBytes(f.size)}</span>`;
      btn.addEventListener('click', () => loadFromDiskViaMcp(f.path));
      fileListEl.appendChild(btn);
    }

    for (const d of data.dirs) {
      const btn = document.createElement('button');
      btn.className = 'file-item';
      btn.innerHTML = `<span class="file-item-name">📁 ${d.name}</span><span class="file-item-meta">Folder</span>`;
      btn.addEventListener('click', () => browseDirViaMcp(d.path));
      fileListEl.appendChild(btn);
    }

    if (data.files.length === 0 && data.dirs.length === 0) {
      fileListEl.innerHTML = '<div class="empty-list">No .stl or .3mf files in this folder</div>';
    }
  } catch (err) {
    fileListEl.innerHTML = `<div class="empty-list">${err instanceof Error ? err.message : String(err)}</div>`;
  }
}

function renderQuickDirs(dirs: QuickDir[]) {
  quickDirsEl.innerHTML = '';
  for (const d of dirs) {
    const chip = document.createElement('button');
    chip.type = 'button';
    chip.className = 'dir-chip';
    chip.textContent = d.label;
    chip.title = d.path;
    chip.addEventListener('click', () => browseDirViaMcp(d.path));
    quickDirsEl.appendChild(chip);
  }
}

// Detect whether we are running inside an Antigravity IDE Custom Editor Webview
const acquireVsCodeApiFn = (
  window as unknown as { acquireVsCodeApi?: () => { postMessage: (msg: unknown) => void } }
).acquireVsCodeApi;
const vscodeApi = typeof acquireVsCodeApiFn === 'function' ? acquireVsCodeApiFn() : null;

if (vscodeApi) {
  // In IDE editor tab mode, Explorer is already on the left; hide the MCP folder browser
  btnBrowse.classList.add('hidden');
  btnEmptyBrowse.classList.add('hidden');

  window.addEventListener('message', async (event) => {
    const msg = event.data as
      | {
          type: 'loadFile';
          fileName: string;
          fileUrl?: string;
          bytes?: Uint8Array | ArrayBuffer;
          base64?: string;
          fileSize?: number;
          theme?: string;
        }
      | { type: 'theme'; theme: string }
      | undefined;
    if (!msg || typeof msg !== 'object') return;

    if (msg.type === 'theme') {
      updateThemeColors(msg.theme);
      requestRender();
      return;
    }

    if (msg.type === 'loadFile') {
      if (msg.theme) updateThemeColors(msg.theme);
      setLoading(true, `Loading ${msg.fileName}...`);
      let requestingFallback = false;
      try {
        let buffer: ArrayBuffer;
        if (msg.bytes) {
          if (msg.bytes instanceof ArrayBuffer) {
            buffer = msg.bytes;
          } else {
            const u8 = new Uint8Array(msg.bytes);
            buffer = u8.buffer.slice(u8.byteOffset, u8.byteOffset + u8.byteLength);
          }
        } else if (msg.fileUrl) {
          const resp = await fetch(msg.fileUrl, { cache: 'no-store' });
          if (!resp.ok) throw new Error(`HTTP ${resp.status} while loading ${msg.fileName}`);
          buffer = await resp.arrayBuffer();
        } else if (msg.base64) {
          buffer = base64ToUint8Array(msg.base64).buffer as ArrayBuffer;
        } else {
          throw new Error('No file source provided by editor.');
        }
        await new Promise((r) => requestAnimationFrame(r));
        loadMeshFromBuffer(buffer, msg.fileName, msg.fileSize ?? buffer.byteLength);
      } catch (err) {
        if (msg.fileUrl && !msg.bytes && !msg.base64) {
          requestingFallback = true;
          vscodeApi.postMessage({ type: 'requestBytes' });
        } else {
          showToast(`Failed to load ${msg.fileName}: ${err instanceof Error ? err.message : String(err)}`);
        }
      } finally {
        if (!requestingFallback) setLoading(false);
      }
    }
  });

  // Notify extension host that the Webview is ready to receive the file
  vscodeApi.postMessage({ type: 'ready' });
} else {
  // Register MCP App handlers BEFORE connect()
  app.ontoolresult = (result) => {
    const data = result.structuredContent as unknown as InitialPayload | undefined;
    if (!data) return;
    if (data.quickDirs) renderQuickDirs(data.quickDirs);
    if (data.initialDir) {
      currentDir = data.initialDir;
      pathInput.value = data.initialDir;
    }
    if (data.error) {
      showToast(data.error);
    }
    if (data.initialFile) {
      void loadFromDiskViaMcp(data.initialFile);
    }
  };

  app.onhostcontextchanged = (ctx) => {
    if (ctx.theme) {
      applyDocumentTheme(ctx.theme);
      updateThemeColors(ctx.theme);
    }
    if (ctx.styles?.variables) {
      applyHostStyleVariables(ctx.styles.variables);
    }
  };

  // Connect to host (gracefully supports standalone browser preview too)
  app
    .connect()
    .then(() => {
      mcpConnected = true;
      const ctx = app.getHostContext();
      if (ctx?.theme) {
        applyDocumentTheme(ctx.theme);
        updateThemeColors(ctx.theme);
      }
      if (ctx?.styles?.variables) {
        applyHostStyleVariables(ctx.styles.variables);
      }
    })
    .catch(() => {
      mcpConnected = false;
    });
}

// UI Event Listeners
btnOpen.addEventListener('click', () => fileInput.click());
btnEmptyOpen.addEventListener('click', () => fileInput.click());

fileInput.addEventListener('change', () => {
  const file = fileInput.files?.[0];
  if (file) {
    void loadLocalBrowserFile(file);
    fileInput.value = '';
  }
});

function toggleBrowser(forceOpen?: boolean) {
  const willOpen = forceOpen ?? browserPanel.classList.contains('hidden');
  browserPanel.classList.toggle('hidden', !willOpen);
  if (willOpen && currentDir) {
    void browseDirViaMcp(currentDir);
  }
}

btnBrowse.addEventListener('click', () => toggleBrowser());
btnEmptyBrowse.addEventListener('click', () => toggleBrowser(true));
btnCloseBrowser.addEventListener('click', () => toggleBrowser(false));

pathForm.addEventListener('submit', (e) => {
  e.preventDefault();
  const val = pathInput.value.trim();
  if (!val) return;
  if (/\.(stl|3mf)$/i.test(val.replace(/^["']|["']$/g, ''))) {
    void loadFromDiskViaMcp(val);
  } else {
    void browseDirViaMcp(val);
  }
});

document.querySelectorAll('.seg-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    const mode = (btn as HTMLElement).dataset.mode as ShadingMode;
    applyShadingMode(mode);
  });
});

btnGrid.addEventListener('click', () => {
  gridHelper.visible = !gridHelper.visible;
  btnGrid.classList.toggle('active', gridHelper.visible);
  requestRender();
});

btnAxes.addEventListener('click', () => {
  axesHelper.visible = !axesHelper.visible;
  btnAxes.classList.toggle('active', axesHelper.visible);
  requestRender();
});

btnSpin.addEventListener('click', () => {
  controls.autoRotate = !controls.autoRotate;
  btnSpin.classList.toggle('active', controls.autoRotate);
  requestRender();
});

btnFit.addEventListener('click', () => {
  fitCameraToModel('iso');
  requestRender();
});

document.querySelectorAll('.cam-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    const view = (btn as HTMLElement).dataset.view as CameraPreset;
    fitCameraToModel(view);
    requestRender();
  });
});

// Drag & Drop anywhere on window
let dragCounter = 0;
window.addEventListener('dragenter', (e) => {
  e.preventDefault();
  dragCounter++;
  dropOverlay.classList.remove('hidden');
});
window.addEventListener('dragover', (e) => {
  e.preventDefault();
});
window.addEventListener('dragleave', (e) => {
  e.preventDefault();
  dragCounter = Math.max(0, dragCounter - 1);
  if (dragCounter === 0) dropOverlay.classList.add('hidden');
});
window.addEventListener('drop', (e) => {
  e.preventDefault();
  dragCounter = 0;
  dropOverlay.classList.add('hidden');
  const file = e.dataTransfer?.files?.[0];
  if (file) void loadLocalBrowserFile(file);
});

// Keyboard shortcuts
window.addEventListener('keydown', (e) => {
  if (document.activeElement === pathInput) return;
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'o') {
    e.preventDefault();
    fileInput.click();
    return;
  }
  switch (e.key.toLowerCase()) {
    case 'r':
    case 'f':
      fitCameraToModel('iso');
      break;
    case 's':
      applyShadingMode('solid');
      break;
    case 'w':
      applyShadingMode(currentShading === 'wireframe' ? 'solid' : 'wireframe');
      break;
    case 'x':
      applyShadingMode(currentShading === 'xray' ? 'solid' : 'xray');
      break;
    case 'g':
      btnGrid.click();
      break;
    case 'a':
      btnAxes.click();
      break;
    case ' ':
      e.preventDefault();
      btnSpin.click();
      break;
    case '1':
      fitCameraToModel('iso');
      break;
    case '2':
      fitCameraToModel('front');
      break;
    case '3':
      fitCameraToModel('back');
      break;
    case '4':
      fitCameraToModel('left');
      break;
    case '5':
      fitCameraToModel('right');
      break;
    case '6':
      fitCameraToModel('top');
      break;
    case '7':
      fitCameraToModel('bottom');
      break;
  }
});

// On-demand render loop with adaptive drag-resolution (keeps rotation smooth even on huge meshes/slow GPUs)
let rafId: number | null = null;
let isRendering = false;
let isInteracting = false;
let reducedQuality = false;
let lastFrameMs = 0;
let idleFrames = 0;

function setPixelRatioIfChanged(ratio: number) {
  if (Math.abs(renderer.getPixelRatio() - ratio) > 0.01) {
    renderer.setPixelRatio(ratio);
  }
}

function requestRender() {
  if (isRendering) return;
  idleFrames = 0;
  if (rafId === null) {
    rafId = requestAnimationFrame(renderFrame);
  }
}

function renderFrame() {
  rafId = null;
  isRendering = true;
  const t0 = performance.now();
  const moved = controls.update();
  renderer.render(scene, camera);
  lastFrameMs = performance.now() - t0;
  isRendering = false;

  // If frame time exceeds 22ms while orbiting, lower resolution during drag for smooth FPS
  if (isInteracting && lastFrameMs > 22 && !reducedQuality) {
    reducedQuality = true;
    setPixelRatioIfChanged(0.75);
  }

  if (controls.autoRotate || moved) {
    idleFrames = 0;
    rafId = requestAnimationFrame(renderFrame);
  } else if (idleFrames < 4) {
    idleFrames++;
    rafId = requestAnimationFrame(renderFrame);
  } else if (reducedQuality && !isInteracting) {
    // Restore crisp full resolution once camera settles
    reducedQuality = false;
    setPixelRatioIfChanged(basePixelRatio);
    rafId = requestAnimationFrame(renderFrame);
  }
}

controls.addEventListener('start', () => {
  isInteracting = true;
  if (lastFrameMs > 22 && !reducedQuality) {
    reducedQuality = true;
    setPixelRatioIfChanged(0.75);
  }
  requestRender();
});
controls.addEventListener('end', () => {
  isInteracting = false;
  if (reducedQuality) {
    reducedQuality = false;
    setPixelRatioIfChanged(basePixelRatio);
  }
  requestRender();
});
controls.addEventListener('change', requestRender);

// Resize handling
const resizeObserver = new ResizeObserver(() => {
  const w = Math.max(1, viewport.clientWidth);
  const h = Math.max(1, viewport.clientHeight);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  renderer.setSize(w, h);
  requestRender();
});
resizeObserver.observe(viewport);

requestRender();
