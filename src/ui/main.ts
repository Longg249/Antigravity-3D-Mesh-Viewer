import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import {
  App,
  applyDocumentTheme,
  applyHostStyleVariables,
} from '@modelcontextprotocol/ext-apps';
import { parseModelBuffer, SUPPORTED_EXTENSIONS } from './parsers';
import {
  createSharpEdgesForMesh,
  fitCircle3D,
  buildCircleOverlay,
  BUILD_PLATES,
  createBuildPlateGroup,
  buildOverhangOverlay,
  createDimBBoxGroup,
  analyzeMeshDiagnostics,
} from './analysis';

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
const compareInput = document.getElementById('compare-input') as HTMLInputElement;
const btnOpen = document.getElementById('btn-open')!;
const btnBrowse = document.getElementById('btn-browse')!;
const btnEmptyOpen = document.getElementById('btn-empty-open')!;
const btnEmptyBrowse = document.getElementById('btn-empty-browse')!;
const btnCloseBrowser = document.getElementById('btn-close-browser')!;
const btnGrid = document.getElementById('btn-grid')!;
const btnAxes = document.getElementById('btn-axes')!;
const btnSpin = document.getElementById('btn-spin')!;
const btnFit = document.getElementById('btn-fit')!;
const btnEdges = document.getElementById('btn-edges')!;
const btnOrtho = document.getElementById('btn-ortho')!;
const btnMeasure = document.getElementById('btn-measure')!;
const btnCut = document.getElementById('btn-cut')!;
const btnParts = document.getElementById('btn-parts')!;
const btnTools = document.getElementById('btn-tools')!;
const btnFlat = document.getElementById('btn-flat')!;
const btnBg = document.getElementById('btn-bg')!;
const iconSun = document.getElementById('icon-sun')!;
const iconMoon = document.getElementById('icon-moon')!;
const btnShot = document.getElementById('btn-shot')!;
const toolsPanel = document.getElementById('tools-panel')!;
const btnToolsClose = document.getElementById('btn-tools-close')!;
const chkOverhang = document.getElementById('chk-overhang') as HTMLInputElement;
const selOverhangAngle = document.getElementById('sel-overhang-angle') as HTMLSelectElement;
const overhangMeta = document.getElementById('overhang-meta')!;
const selPlate = document.getElementById('sel-plate') as HTMLSelectElement;
const plateBadge = document.getElementById('plate-badge')!;
const chkBbox = document.getElementById('chk-bbox') as HTMLInputElement;
const btnCompareLoad = document.getElementById('btn-compare-load')!;
const compareMeta = document.getElementById('compare-meta')!;
const compareActions = document.getElementById('compare-actions')!;
const btnCompareClear = document.getElementById('btn-compare-clear')!;
const btnMeshCheck = document.getElementById('btn-mesh-check')!;
const diagMeta = document.getElementById('diag-meta')!;
const measureBar = document.getElementById('measure-bar')!;
const measureReadout = document.getElementById('measure-readout')!;
const btnMeasureClear = document.getElementById('btn-measure-clear')!;
const btnMeasureClose = document.getElementById('btn-measure-close')!;
const cutPanel = document.getElementById('cut-panel')!;
const cutSlider = document.getElementById('cut-slider') as HTMLInputElement;
const cutValueEl = document.getElementById('cut-value')!;
const btnCutFlip = document.getElementById('btn-cut-flip')!;
const btnCutClose = document.getElementById('btn-cut-close')!;
const partsPanel = document.getElementById('parts-panel')!;
const partsTitle = document.getElementById('parts-title')!;
const partsListEl = document.getElementById('parts-list')!;
const btnPartsAll = document.getElementById('btn-parts-all')!;
const btnPartsClose = document.getElementById('btn-parts-close')!;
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
const statVol = document.getElementById('stat-vol')!;
const statTris = document.getElementById('stat-tris')!;
const statParts = document.getElementById('stat-parts')!;
const statFile = document.getElementById('stat-file')!;

// Three.js Scene Setup (opaque canvas = direct GPU presentation, no compositor alpha blend)
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x111318);

const initAspect = Math.max(1, viewport.clientWidth) / Math.max(1, viewport.clientHeight);
const perspCamera = new THREE.PerspectiveCamera(35, initAspect, 0.01, 100000);
perspCamera.position.set(140, 110, 140);
scene.add(perspCamera);

const orthoCamera = new THREE.OrthographicCamera(-100 * initAspect, 100 * initAspect, 100, -100, -50000, 50000);
orthoCamera.position.copy(perspCamera.position);
scene.add(orthoCamera);

let isOrtho = false;
let activeCamera: THREE.PerspectiveCamera | THREE.OrthographicCamera = perspCamera;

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

const controls = new OrbitControls(activeCamera, renderer.domElement);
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
activeCamera.add(keyLight);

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
let currentRawSize = new THREE.Vector3();
let currentShading: ShadingMode = 'solid';
let isFlatShading = true;
let showSharpEdges = false;
let isLightTheme = false;
let manualBgOverride: 'light' | 'dark' | null = null;
let currentDir: string | null = null;
let currentFileName = 'model';
let mcpConnected = false;
let toastTimer: number | null = null;

// Parts & Overlays state
let modelMeshes: THREE.Mesh[] = [];
const sharpEdgeOverlays: THREE.LineSegments[] = [];
let overhangGroup: THREE.Group | null = null;
let buildPlateGroup: THREE.Group | null = null;
let dimBBoxGroup: THREE.Group | null = null;
let diagHighlightGroup: THREE.Group | null = null;
let compareRoot: THREE.Group | null = null;

// Measure state
let isMeasuring = false;
let measureMode: 'dist' | 'circle' = 'dist';
const measurePoints: THREE.Vector3[] = [];
const measureGroup = new THREE.Group();
scene.add(measureGroup);
const raycaster = new THREE.Raycaster();
let pointerDownPos = { x: 0, y: 0 };

// Section Cut state
let cutActive = false;
let cutAxis: 'x' | 'y' | 'z' = 'z';
let cutFlipped = false;
const clipPlane = new THREE.Plane(new THREE.Vector3(0, -1, 0), 10000);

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

function updateThemeColors(theme?: string, isManual = false) {
  if (!isManual && manualBgOverride) {
    theme = manualBgOverride;
  }
  isLightTheme = theme === 'light';
  document.documentElement.setAttribute('data-theme', isLightTheme ? 'light' : 'dark');
  scene.background = new THREE.Color(isLightTheme ? 0xf4f6f9 : 0x111318);
  iconSun.classList.toggle('hidden', isLightTheme);
  iconMoon.classList.toggle('hidden', !isLightTheme);
  btnBg.classList.toggle('active', isLightTheme);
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

function disposeObjectGroup(group: THREE.Group | null) {
  if (!group) return;
  group.traverse((obj) => {
    const anyObj = obj as THREE.Mesh;
    if (anyObj.geometry) anyObj.geometry.dispose();
    const mat = anyObj.material;
    if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
    else if (mat) mat.dispose();
    if ((obj as THREE.Sprite).isSprite) {
      const sm = (obj as THREE.Sprite).material as THREE.SpriteMaterial;
      sm.map?.dispose();
    }
  });
  scene.remove(group);
}

function clearSharpEdges() {
  for (const line of sharpEdgeOverlays) {
    line.parent?.remove(line);
    line.geometry.dispose();
    (line.material as THREE.Material).dispose();
  }
  sharpEdgeOverlays.length = 0;
}

function rebuildSharpEdges() {
  clearSharpEdges();
  if (!showSharpEdges || !currentModelRoot) return;
  const activePlanes = cutActive ? [clipPlane] : [];
  for (const mesh of modelMeshes) {
    const edges = createSharpEdgesForMesh(mesh, isLightTheme, activePlanes, 25);
    mesh.add(edges);
    sharpEdgeOverlays.push(edges);
  }
}

function disposeCurrentModel() {
  clearSharpEdges();
  disposeObjectGroup(overhangGroup);
  overhangGroup = null;
  disposeObjectGroup(dimBBoxGroup);
  dimBBoxGroup = null;
  disposeObjectGroup(diagHighlightGroup);
  diagHighlightGroup = null;
  disposeObjectGroup(compareRoot);
  compareRoot = null;
  compareMeta.classList.add('hidden');
  compareActions.classList.add('hidden');
  diagMeta.classList.add('hidden');
  overhangMeta.classList.add('hidden');
  chkOverhang.checked = false;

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
  document.querySelectorAll('.seg-btn[data-mode]').forEach((btn) => {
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

  const activePlanes = cutActive ? [clipPlane] : [];
  const activeSide = cutActive ? THREE.DoubleSide : THREE.FrontSide;

  currentModelRoot.traverse((obj) => {
    if (!(obj as THREE.Mesh).isMesh) return;
    const mesh = obj as THREE.Mesh;
    const orig = originalMaterials.get(mesh);
    if (!orig) return;

    if (mode === 'solid' || mode === 'both') {
      mesh.material = orig;
      const list = Array.isArray(orig) ? orig : [orig];
      for (const m of list) {
        if ('wireframe' in m) (m as THREE.MeshPhongMaterial).wireframe = false;
        if ('flatShading' in m) {
          const pm = m as THREE.MeshPhongMaterial;
          if (pm.flatShading !== isFlatShading) {
            pm.flatShading = isFlatShading;
            pm.needsUpdate = true;
          }
        }
        m.transparent = false;
        m.opacity = 1;
        m.depthWrite = true;
        m.side = activeSide;
        m.clippingPlanes = activePlanes;
      }
      if (mode === 'both') {
        const wireGeo = new THREE.WireframeGeometry(mesh.geometry);
        const wireMat = new THREE.LineBasicMaterial({
          color: isLightTheme ? 0x0f172a : 0xe2e8f0,
          transparent: true,
          opacity: 0.25,
          clippingPlanes: activePlanes,
        });
        const lines = new THREE.LineSegments(wireGeo, wireMat);
        mesh.add(lines);
        wireOverlays.push(lines);
      }
    } else if (mode === 'wireframe') {
      mesh.material = new THREE.MeshBasicMaterial({
        color: isLightTheme ? 0x2563eb : 0x60a5fa,
        wireframe: true,
        clippingPlanes: activePlanes,
      });
    } else if (mode === 'xray') {
      mesh.material = new THREE.MeshPhongMaterial({
        color: isLightTheme ? 0x2563eb : 0x38bdf8,
        specular: 0x222222,
        shininess: 25,
        flatShading: isFlatShading,
        transparent: true,
        opacity: 0.32,
        depthWrite: false,
        side: THREE.DoubleSide,
        clippingPlanes: activePlanes,
      });
    }
  });
  if (showSharpEdges) rebuildSharpEdges();
  requestRender();
}

function toggleOrthoCamera(forceOrtho?: boolean) {
  const next = forceOrtho ?? !isOrtho;
  if (next === isOrtho) return;
  isOrtho = next;
  btnOrtho.classList.toggle('active', isOrtho);

  const aspect = Math.max(1, viewport.clientWidth) / Math.max(1, viewport.clientHeight);
  const target = controls.target.clone();
  const prevCam = activeCamera;

  if (isOrtho) {
    const dist = perspCamera.position.distanceTo(target);
    const halfH = Math.max(1, Math.tan((perspCamera.fov * Math.PI) / 360) * dist);
    orthoCamera.left = -halfH * aspect;
    orthoCamera.right = halfH * aspect;
    orthoCamera.top = halfH;
    orthoCamera.bottom = -halfH;
    orthoCamera.zoom = 1;
    orthoCamera.position.copy(perspCamera.position);
    orthoCamera.quaternion.copy(perspCamera.quaternion);
    orthoCamera.updateProjectionMatrix();
    activeCamera = orthoCamera;
  } else {
    const halfH = (orthoCamera.top - orthoCamera.bottom) / (2 * Math.max(0.001, orthoCamera.zoom));
    const dist = halfH / Math.tan((perspCamera.fov * Math.PI) / 360);
    const dir = new THREE.Vector3().subVectors(orthoCamera.position, target).normalize();
    perspCamera.aspect = aspect;
    perspCamera.position.copy(target).addScaledVector(dir, dist);
    perspCamera.updateProjectionMatrix();
    activeCamera = perspCamera;
  }

  prevCam.remove(keyLight);
  activeCamera.add(keyLight);
  controls.object = activeCamera;
  controls.update();
  requestRender();
}

function fitCameraToModel(preset: CameraPreset = 'iso') {
  if (!currentModelRoot || currentBounds.isEmpty()) return;

  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  currentBounds.getSize(size);
  currentBounds.getCenter(center);

  const maxDim = Math.max(size.x, size.y, size.z, 1);
  const fov = (perspCamera.fov * Math.PI) / 180;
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

  perspCamera.near = Math.max(0.01, maxDim / 2000);
  perspCamera.far = Math.max(2000, maxDim * 50);
  perspCamera.updateProjectionMatrix();
  perspCamera.position.copy(center).addScaledVector(dir, dist);

  const aspect = Math.max(1, viewport.clientWidth) / Math.max(1, viewport.clientHeight);
  const halfH = maxDim * 0.82;
  orthoCamera.left = -halfH * aspect;
  orthoCamera.right = halfH * aspect;
  orthoCamera.top = halfH;
  orthoCamera.bottom = -halfH;
  orthoCamera.zoom = 1;
  orthoCamera.position.copy(center).addScaledVector(dir, dist);
  orthoCamera.updateProjectionMatrix();

  controls.target.copy(center);
  controls.minDistance = maxDim * 0.08;
  controls.maxDistance = maxDim * 18;
  controls.update();
}

function computeMeshVolumeMm3(mesh: THREE.Mesh): number {
  const geo = mesh.geometry;
  const pos = geo.attributes.position;
  if (!pos) return 0;
  const idx = geo.index;
  const arr = pos.array;
  let vol6 = 0;

  if (idx) {
    const indices = idx.array;
    for (let i = 0; i < indices.length; i += 3) {
      const a = indices[i] * 3;
      const b = indices[i + 1] * 3;
      const c = indices[i + 2] * 3;
      const ax = arr[a], ay = arr[a + 1], az = arr[a + 2];
      const bx = arr[b], by = arr[b + 1], bz = arr[b + 2];
      const cx = arr[c], cy = arr[c + 1], cz = arr[c + 2];
      vol6 += ax * (by * cz - bz * cy) + ay * (bz * cx - bx * cz) + az * (bx * cy - by * cx);
    }
  } else {
    for (let i = 0; i < arr.length; i += 9) {
      const ax = arr[i], ay = arr[i + 1], az = arr[i + 2];
      const bx = arr[i + 3], by = arr[i + 4], bz = arr[i + 5];
      const cx = arr[i + 6], cy = arr[i + 7], cz = arr[i + 8];
      vol6 += ax * (by * cz - bz * cy) + ay * (bz * cx - bx * cz) + az * (bx * cy - by * cx);
    }
  }
  const scaleDet = Math.abs(mesh.matrixWorld.determinant());
  return (Math.abs(vol6) / 6) * (Number.isFinite(scaleDet) && scaleDet > 0 ? scaleDet : 1);
}

function clearMeasurement() {
  measurePoints.length = 0;
  while (measureGroup.children.length > 0) {
    const child = measureGroup.children.pop()!;
    child.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.geometry) m.geometry.dispose();
      if (Array.isArray(m.material)) m.material.forEach((mm) => mm.dispose());
      else if (m.material) m.material.dispose();
    });
  }
  measureReadout.textContent =
    measureMode === 'circle'
      ? 'Click 3 points on a hole/arc edge to measure Ø (mm)'
      : 'Click 2 points on the model to measure distance (mm)';
  requestRender();
}

function setMeasureMode(active: boolean) {
  isMeasuring = active;
  btnMeasure.classList.toggle('active', active);
  measureBar.classList.toggle('hidden', !active);
  viewport.classList.toggle('measuring', active);
  if (!active) clearMeasurement();
  else clearMeasurement();
}

function updateMeasurementVisuals() {
  while (measureGroup.children.length > 0) {
    const child = measureGroup.children.pop()!;
    child.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.geometry) m.geometry.dispose();
      if (Array.isArray(m.material)) m.material.forEach((mm) => mm.dispose());
      else if (m.material) m.material.dispose();
    });
  }

  const size = new THREE.Vector3();
  currentBounds.getSize(size);
  const markerRadius = Math.max(0.4, Math.max(size.x, size.y, size.z) * 0.012);
  const ptColor = measureMode === 'circle' ? 0x22c55e : 0xf97316;

  for (const pt of measurePoints) {
    const sphere = new THREE.Mesh(
      new THREE.SphereGeometry(markerRadius, 14, 14),
      new THREE.MeshBasicMaterial({ color: ptColor, depthTest: false }),
    );
    sphere.renderOrder = 999;
    sphere.position.copy(pt);
    measureGroup.add(sphere);
  }

  if (measureMode === 'dist') {
    if (measurePoints.length === 1) {
      measureReadout.textContent = 'Point 1 set — click 2nd point on the model';
    } else if (measurePoints.length === 2) {
      const [p1, p2] = measurePoints;
      const lineGeo = new THREE.BufferGeometry().setFromPoints([p1, p2]);
      const lineMat = new THREE.LineBasicMaterial({ color: 0xf97316, depthTest: false });
      const line = new THREE.Line(lineGeo, lineMat);
      line.renderOrder = 998;
      measureGroup.add(line);

      const dist = p1.distanceTo(p2);
      const dx = Math.abs(p2.x - p1.x);
      const dy = Math.abs(p2.z - p1.z);
      const dz = Math.abs(p2.y - p1.y);
      measureReadout.textContent = `d = ${dist.toFixed(2)} mm   (ΔX ${dx.toFixed(2)} · ΔY ${dy.toFixed(2)} · ΔZ ${dz.toFixed(2)})`;
    }
  } else {
    if (measurePoints.length === 1) {
      measureReadout.textContent = 'Point 1/3 set — click 2nd point on hole edge';
    } else if (measurePoints.length === 2) {
      measureReadout.textContent = 'Point 2/3 set — click 3rd point on hole edge';
    } else if (measurePoints.length === 3) {
      const fit = fitCircle3D(measurePoints[0], measurePoints[1], measurePoints[2]);
      if (!fit) {
        measureReadout.textContent = 'Points are collinear — click 3 non-collinear points';
      } else {
        measureGroup.add(buildCircleOverlay(fit, markerRadius));
        measureReadout.textContent = `Ø = ${fit.diameter.toFixed(2)} mm   (R = ${fit.radius.toFixed(2)} mm)`;
      }
    }
  }
  requestRender();
}

function updateSectionCut() {
  renderer.localClippingEnabled = cutActive;
  if (!cutActive || currentBounds.isEmpty()) {
    applyShadingMode(currentShading);
    return;
  }

  const t = parseFloat(cutSlider.value) / 100;
  let minVal = 0;
  let maxVal = 1;
  const normal = new THREE.Vector3();

  if (cutAxis === 'z') {
    minVal = currentBounds.min.y;
    maxVal = currentBounds.max.y;
    normal.set(0, cutFlipped ? 1 : -1, 0);
  } else if (cutAxis === 'x') {
    minVal = currentBounds.min.x;
    maxVal = currentBounds.max.x;
    normal.set(cutFlipped ? 1 : -1, 0, 0);
  } else {
    minVal = currentBounds.min.z;
    maxVal = currentBounds.max.z;
    normal.set(0, 0, cutFlipped ? 1 : -1);
  }

  const pos = minVal + (maxVal - minVal) * t;
  clipPlane.normal.copy(normal);
  clipPlane.constant = cutFlipped ? -pos : pos;

  const mmFromMin = pos - minVal;
  cutValueEl.textContent = `${cutAxis.toUpperCase()} = ${mmFromMin.toFixed(1)} mm`;
  requestRender();
}

function setCutMode(active: boolean) {
  cutActive = active;
  btnCut.classList.toggle('active', active);
  cutPanel.classList.toggle('hidden', !active);
  if (active) {
    cutSlider.value = '60';
    updateSectionCut();
    applyShadingMode(currentShading);
  } else {
    renderer.localClippingEnabled = false;
    applyShadingMode(currentShading);
  }
}

function rebuildPartsList() {
  partsTitle.textContent = `Parts (${modelMeshes.length})`;
  partsListEl.innerHTML = '';
  if (modelMeshes.length === 0) {
    partsListEl.innerHTML = '<div class="empty-list">No parts loaded</div>';
    return;
  }

  modelMeshes.forEach((mesh, idx) => {
    const row = document.createElement('div');
    row.className = `part-row${mesh.visible ? '' : ' dimmed'}`;

    const orig = originalMaterials.get(mesh);
    const firstMat = Array.isArray(orig) ? orig[0] : orig;
    const hexColor =
      firstMat && 'color' in firstMat && (firstMat as THREE.MeshPhongMaterial).color
        ? '#' + (firstMat as THREE.MeshPhongMaterial).color.getHexString()
        : '#5b9bd5';

    const swatch = document.createElement('span');
    swatch.className = 'part-swatch';
    swatch.style.background = hexColor;

    const label = document.createElement('span');
    label.className = 'part-name';
    label.textContent = mesh.name || `Part ${idx + 1}`;
    label.title = label.textContent;

    const eye = document.createElement('button');
    eye.type = 'button';
    eye.className = 'part-eye';
    eye.textContent = mesh.visible ? 'Hide' : 'Show';

    const toggleVis = () => {
      mesh.visible = !mesh.visible;
      row.classList.toggle('dimmed', !mesh.visible);
      eye.textContent = mesh.visible ? 'Hide' : 'Show';
      requestRender();
    };

    eye.addEventListener('click', (e) => {
      e.stopPropagation();
      toggleVis();
    });

    row.addEventListener('click', () => {
      // Focus camera on this part (make sure it's visible)
      if (!mesh.visible) toggleVis();
      const partBox = new THREE.Box3().setFromObject(mesh);
      if (!partBox.isEmpty()) {
        const prevBounds = currentBounds;
        currentBounds = partBox;
        fitCameraToModel('iso');
        currentBounds = prevBounds;
        requestRender();
      }
    });

    row.appendChild(swatch);
    row.appendChild(label);
    row.appendChild(eye);
    partsListEl.appendChild(row);
  });
}

function updateOverhangView() {
  disposeObjectGroup(overhangGroup);
  overhangGroup = null;

  if (!chkOverhang.checked || !currentModelRoot) {
    if (currentModelRoot) currentModelRoot.visible = true;
    overhangMeta.classList.add('hidden');
    requestRender();
    return;
  }

  const angle = parseFloat(selOverhangAngle.value) || 45;
  const activePlanes = cutActive ? [clipPlane] : [];
  const { group, overhangPercent } = buildOverhangOverlay(modelMeshes, angle, activePlanes);
  overhangGroup = group;
  scene.add(overhangGroup);
  currentModelRoot.visible = false;

  overhangMeta.textContent = `Red areas ≥ ${angle}° overhang: ${overhangPercent.toFixed(1)}% of surface`;
  overhangMeta.classList.remove('hidden');
  requestRender();
}

function updateBuildPlateView() {
  disposeObjectGroup(buildPlateGroup);
  buildPlateGroup = null;

  const preset = BUILD_PLATES.find((p) => p.id === selPlate.value) ?? BUILD_PLATES[0];
  if (!preset || preset.w <= 0) {
    plateBadge.classList.add('hidden');
    requestRender();
    return;
  }

  const exceeds =
    currentModelRoot !== null &&
    (currentRawSize.x > preset.w || currentRawSize.y > preset.d || currentRawSize.z > preset.h);

  buildPlateGroup = createBuildPlateGroup(preset, exceeds, isLightTheme);
  scene.add(buildPlateGroup);

  if (currentModelRoot) {
    plateBadge.textContent = exceeds ? 'Exceeds Plate ⚠' : 'Fits Plate ✓';
    plateBadge.className = `badge ${exceeds ? 'warn' : 'ok'}`;
    plateBadge.classList.remove('hidden');
  } else {
    plateBadge.classList.add('hidden');
  }
  requestRender();
}

function updateDimBBoxView() {
  disposeObjectGroup(dimBBoxGroup);
  dimBBoxGroup = null;
  if (chkBbox.checked && currentModelRoot && !currentBounds.isEmpty()) {
    dimBBoxGroup = createDimBBoxGroup(currentBounds, currentRawSize);
    scene.add(dimBBoxGroup);
  }
  requestRender();
}

function clearCompareOverlay() {
  disposeObjectGroup(compareRoot);
  compareRoot = null;
  compareMeta.classList.add('hidden');
  compareActions.classList.add('hidden');
  applyShadingMode(currentShading);
  requestRender();
}

async function loadCompareFile(file: File) {
  if (!currentModelRoot) {
    showToast('Open a primary model first before loading a comparison file.');
    return;
  }
  const ext = file.name.split('.').pop()?.toLowerCase() || '';
  if (!(SUPPORTED_EXTENSIONS as readonly string[]).includes(ext)) {
    showToast(`Unsupported format ".${ext}".`);
    return;
  }

  setLoading(true, `Comparing with ${file.name}...`);
  try {
    const buffer = await file.arrayBuffer();
    const { group: rawComp, isZUp } = await parseModelBuffer(buffer, ext);

    disposeObjectGroup(compareRoot);

    const rawBox = new THREE.Box3().setFromObject(rawComp);
    const compRawSize = new THREE.Vector3();
    rawBox.getSize(compRawSize);

    const root = new THREE.Group();
    root.add(rawComp);
    if (isZUp) rawComp.rotation.x = -Math.PI / 2;
    root.updateMatrixWorld(true);

    const box = new THREE.Box3().setFromObject(root);
    const center = new THREE.Vector3();
    box.getCenter(center);
    rawComp.position.set(-center.x, -box.min.y, -center.z);
    root.updateMatrixWorld(true);

    const compMat = new THREE.MeshPhongMaterial({
      color: 0xf97316,
      specular: 0x222222,
      shininess: 30,
      flatShading: isFlatShading,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const primMat = new THREE.MeshPhongMaterial({
      color: 0x38bdf8,
      specular: 0x222222,
      shininess: 30,
      flatShading: isFlatShading,
      transparent: true,
      opacity: 0.62,
      depthWrite: false,
      side: THREE.DoubleSide,
    });

    root.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) {
        (o as THREE.Mesh).material = compMat;
      }
      o.matrixAutoUpdate = false;
      o.updateMatrix();
    });

    for (const m of modelMeshes) {
      m.material = primMat;
    }

    compareRoot = root;
    scene.add(compareRoot);

    const dx = compRawSize.x - currentRawSize.x;
    const dy = compRawSize.y - currentRawSize.y;
    const dz = compRawSize.z - currentRawSize.z;
    const fmt = (n: number) => `${n >= 0 ? '+' : ''}${n.toFixed(2)}`;
    compareMeta.textContent = `vs ${file.name}  (ΔX ${fmt(dx)} · ΔY ${fmt(dy)} · ΔZ ${fmt(dz)} mm)`;
    compareMeta.classList.remove('hidden');
    compareActions.classList.remove('hidden');
    requestRender();
  } catch (err) {
    showToast(`Compare failed: ${err instanceof Error ? err.message : String(err)}`);
  } finally {
    setLoading(false);
  }
}

function runMeshDiagnostics() {
  if (!currentModelRoot || modelMeshes.length === 0) {
    showToast('Load a model first.');
    return;
  }
  disposeObjectGroup(diagHighlightGroup);
  diagHighlightGroup = null;

  const t0 = performance.now();
  const res = analyzeMeshDiagnostics(modelMeshes);
  const ms = Math.max(1, Math.round(performance.now() - t0));

  if (res.highlightGroup.children.length > 0) {
    diagHighlightGroup = res.highlightGroup;
    scene.add(diagHighlightGroup);
  }

  diagMeta.textContent = res.watertight
    ? `✓ Watertight manifold mesh (${ms}ms)`
    : `⚠ Open edges: ${res.openEdges.toLocaleString()} · Non-manifold: ${res.nonManifoldEdges.toLocaleString()} · Degenerate: ${res.degenerateTriangles.toLocaleString()} (${ms}ms)`;
  diagMeta.classList.remove('hidden');
  requestRender();
}

function takeSnapshot() {
  if (!currentModelRoot) {
    showToast('Load a model first to take a screenshot.');
    return;
  }
  renderer.render(scene, activeCamera);
  const dataUrl = renderer.domElement.toDataURL('image/png');
  const link = document.createElement('a');
  const baseName = currentFileName.replace(/\.(stl|3mf|obj|ply|glb|gltf)$/i, '') || 'model';
  link.download = `${baseName}-preview.png`;
  link.href = dataUrl;
  link.click();
  showToast(`Saved ${baseName}-preview.png`, 2200);
}

async function loadMeshFromBuffer(buffer: ArrayBuffer, fileName: string, fileSize: number) {
  const t0 = performance.now();
  const ext = fileName.split('.').pop()?.toLowerCase() || '';
  if (!(SUPPORTED_EXTENSIONS as readonly string[]).includes(ext)) {
    showToast(`Unsupported format ".${ext}". Supported: .stl, .3mf, .obj, .ply, .glb, .gltf`);
    return;
  }

  disposeCurrentModel();
  clearMeasurement();
  modelMeshes = [];
  currentFileName = fileName;

  const { group: rawGroup, isZUp } = await parseModelBuffer(buffer, ext);

  // Normalize materials and count geometry stats
  let triangles = 0;
  let parts = 0;

  rawGroup.traverse((obj) => {
    if (!(obj as THREE.Mesh).isMesh) return;
    const mesh = obj as THREE.Mesh;
    const geo = mesh.geometry;
    if (!geo || !geo.attributes.position || geo.attributes.position.count === 0) return;

    parts++;
    modelMeshes.push(mesh);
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

  // Measure original dimensions (mm) before orientation adjustment
  const rawBox = new THREE.Box3().setFromObject(rawGroup);
  const rawSize = new THREE.Vector3();
  rawBox.getSize(rawSize);
  currentRawSize.copy(isZUp ? rawSize : new THREE.Vector3(rawSize.x, rawSize.z, rawSize.y));

  // Wrap in root group rotated -90 deg X if Z-up so model sits upright on XZ build plate
  const root = new THREE.Group();
  root.add(rawGroup);
  if (isZUp) rawGroup.rotation.x = -Math.PI / 2;
  root.updateMatrixWorld(true);

  const box = new THREE.Box3().setFromObject(root);
  const center = new THREE.Vector3();
  box.getCenter(center);

  // Center X/Z at origin and rest bottom on Y=0
  rawGroup.position.set(-center.x, -box.min.y, -center.z);
  root.updateMatrixWorld(true);

  // Compute total volume (cm^3) and estimated PLA weight (1.24 g/cm^3)
  let totalVolMm3 = 0;
  for (const m of modelMeshes) {
    totalVolMm3 += computeMeshVolumeMm3(m);
  }
  const volCm3 = totalVolMm3 / 1000;
  const plaGrams = volCm3 * 1.24;

  // Freeze static transforms so Three.js doesn't recompute matrices every frame
  root.traverse((o) => {
    o.matrixAutoUpdate = false;
    o.updateMatrix();
  });

  currentModelRoot = root;
  scene.add(root);
  currentBounds = new THREE.Box3().setFromObject(root);

  // Scale grid & axes to match model scale
  const maxDim = Math.max(currentRawSize.x, currentRawSize.y, currentRawSize.z, 10);
  const gridScale = Math.max(0.25, (maxDim * 2.4) / 220);
  gridHelper.scale.set(gridScale, 1, gridScale);
  axesHelper.scale.setScalar(Math.max(0.2, (maxDim * 0.45) / 60));

  rebuildPartsList();
  if (cutActive) updateSectionCut();
  applyShadingMode(currentShading);
  updateBuildPlateView();
  updateDimBBoxView();
  fitCameraToModel('iso');
  requestRender();

  const elapsedMs = Math.max(1, Math.round(performance.now() - t0));

  // Update UI
  emptyState.classList.add('hidden');
  hudStats.classList.remove('hidden');
  fileExtEl.textContent = ext.toUpperCase();
  fileNameEl.textContent = fileName;
  filePillEl.title = fileName;
  statSize.textContent = `${currentRawSize.x.toFixed(1)} × ${currentRawSize.y.toFixed(1)} × ${currentRawSize.z.toFixed(1)}`;
  statVol.textContent = volCm3 >= 0.05 ? `${volCm3.toFixed(1)} cm³ · ~${plaGrams.toFixed(1)} g` : '—';
  statTris.textContent = Math.round(triangles).toLocaleString();
  statParts.textContent = String(parts);
  statFile.textContent = `${formatBytes(fileSize)} · ${elapsedMs}ms`;
}

async function loadLocalBrowserFile(file: File) {
  setLoading(true, `Loading ${file.name}...`);
  try {
    const buffer = await file.arrayBuffer();
    await loadMeshFromBuffer(buffer, file.name, file.size);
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
    await loadMeshFromBuffer(merged.buffer, fileName, totalSize);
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
        await loadMeshFromBuffer(buffer, msg.fileName, msg.fileSize ?? buffer.byteLength);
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
  if (/\.(stl|3mf|obj|ply|glb|gltf)$/i.test(val.replace(/^["']|["']$/g, ''))) {
    void loadFromDiskViaMcp(val);
  } else {
    void browseDirViaMcp(val);
  }
});

document.querySelectorAll('.seg-btn[data-mode]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const mode = (btn as HTMLElement).dataset.mode as ShadingMode;
    applyShadingMode(mode);
  });
});

// Sharp CAD Edges toggle
btnEdges.addEventListener('click', () => {
  showSharpEdges = !showSharpEdges;
  btnEdges.classList.toggle('active', showSharpEdges);
  rebuildSharpEdges();
  requestRender();
});

// Orthographic / Perspective toggle
btnOrtho.addEventListener('click', () => toggleOrthoCamera());

// Print & CAD Inspector drawer toggle
function toggleToolsPanel(forceOpen?: boolean) {
  const willOpen = forceOpen ?? toolsPanel.classList.contains('hidden');
  toolsPanel.classList.toggle('hidden', !willOpen);
  btnTools.classList.toggle('active', willOpen);
  if (willOpen) {
    partsPanel.classList.add('hidden');
    btnParts.classList.remove('active');
  }
}
btnTools.addEventListener('click', () => toggleToolsPanel());
btnToolsClose.addEventListener('click', () => toggleToolsPanel(false));

chkOverhang.addEventListener('change', () => updateOverhangView());
selOverhangAngle.addEventListener('change', () => {
  if (chkOverhang.checked) updateOverhangView();
});
selPlate.addEventListener('change', () => updateBuildPlateView());
chkBbox.addEventListener('change', () => updateDimBBoxView());

btnCompareLoad.addEventListener('click', () => compareInput.click());
compareInput.addEventListener('change', () => {
  const file = compareInput.files?.[0];
  if (file) {
    void loadCompareFile(file);
    compareInput.value = '';
  }
});
btnCompareClear.addEventListener('click', () => clearCompareOverlay());
btnMeshCheck.addEventListener('click', () => runMeshDiagnostics());

// Measure tool listeners
btnMeasure.addEventListener('click', () => setMeasureMode(!isMeasuring));
btnMeasureClear.addEventListener('click', () => clearMeasurement());
btnMeasureClose.addEventListener('click', () => setMeasureMode(false));

document.querySelectorAll('.measure-mode-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    measureMode = ((btn as HTMLElement).dataset.mmode as 'dist' | 'circle') || 'dist';
    document.querySelectorAll('.measure-mode-btn').forEach((b) => {
      b.classList.toggle('active', (b as HTMLElement).dataset.mmode === measureMode);
    });
    clearMeasurement();
  });
});

renderer.domElement.addEventListener('pointerdown', (e) => {
  pointerDownPos = { x: e.clientX, y: e.clientY };
});
renderer.domElement.addEventListener('pointerup', (e) => {
  if (!isMeasuring || e.button !== 0 || !currentModelRoot) return;
  const moved = Math.hypot(e.clientX - pointerDownPos.x, e.clientY - pointerDownPos.y);
  if (moved > 5) return; // Ignore orbit drags

  const rect = renderer.domElement.getBoundingClientRect();
  const ndc = new THREE.Vector2(
    ((e.clientX - rect.left) / rect.width) * 2 - 1,
    -((e.clientY - rect.top) / rect.height) * 2 + 1,
  );
  raycaster.setFromCamera(ndc, activeCamera);
  const targets = overhangGroup ? (overhangGroup.children as THREE.Mesh[]) : modelMeshes.filter((m) => m.visible);
  const hits = raycaster.intersectObjects(targets, false);
  if (hits.length === 0) return;

  const maxPts = measureMode === 'circle' ? 3 : 2;
  if (measurePoints.length >= maxPts) measurePoints.length = 0;
  measurePoints.push(hits[0].point.clone());
  updateMeasurementVisuals();
});

// Section Cut listeners
btnCut.addEventListener('click', () => setCutMode(!cutActive));
btnCutClose.addEventListener('click', () => setCutMode(false));
btnCutFlip.addEventListener('click', () => {
  cutFlipped = !cutFlipped;
  btnCutFlip.classList.toggle('active', cutFlipped);
  updateSectionCut();
});
cutSlider.addEventListener('input', () => updateSectionCut());
document.querySelectorAll('.cut-axis-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    cutAxis = ((btn as HTMLElement).dataset.axis as 'x' | 'y' | 'z') || 'z';
    document.querySelectorAll('.cut-axis-btn').forEach((b) => {
      b.classList.toggle('active', (b as HTMLElement).dataset.axis === cutAxis);
    });
    updateSectionCut();
  });
});

// Parts Inspector listeners
function togglePartsPanel(forceOpen?: boolean) {
  const willOpen = forceOpen ?? partsPanel.classList.contains('hidden');
  partsPanel.classList.toggle('hidden', !willOpen);
  btnParts.classList.toggle('active', willOpen);
}
btnParts.addEventListener('click', () => togglePartsPanel());
btnPartsClose.addEventListener('click', () => togglePartsPanel(false));
btnPartsAll.addEventListener('click', () => {
  for (const m of modelMeshes) m.visible = true;
  rebuildPartsList();
  requestRender();
});

// Flat / Smooth CAD shading toggle
btnFlat.addEventListener('click', () => {
  isFlatShading = !isFlatShading;
  btnFlat.classList.toggle('active', isFlatShading);
  applyShadingMode(currentShading);
});

// Light / Dark background toggle
function toggleBackgroundTheme() {
  const next: 'light' | 'dark' = isLightTheme ? 'dark' : 'light';
  manualBgOverride = next;
  updateThemeColors(next, true);
}
btnBg.addEventListener('click', toggleBackgroundTheme);

// PNG Snapshot
btnShot.addEventListener('click', () => takeSnapshot());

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
    case 'escape':
      if (isMeasuring) setMeasureMode(false);
      else if (cutActive) setCutMode(false);
      break;
    case 'e':
      btnEdges.click();
      break;
    case 'o':
      toggleOrthoCamera();
      break;
    case 't':
      toggleToolsPanel();
      break;
    case 'm':
      setMeasureMode(!isMeasuring);
      break;
    case 'c':
      setCutMode(!cutActive);
      break;
    case 'p':
      togglePartsPanel();
      break;
    case 'n':
      btnFlat.click();
      break;
    case 'b':
      toggleBackgroundTheme();
      break;
    case 'r':
    case 'f':
      fitCameraToModel('iso');
      requestRender();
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
  renderer.render(scene, activeCamera);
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
  const aspect = w / h;
  perspCamera.aspect = aspect;
  perspCamera.updateProjectionMatrix();
  const halfH = (orthoCamera.top - orthoCamera.bottom) / 2;
  orthoCamera.left = -halfH * aspect;
  orthoCamera.right = halfH * aspect;
  orthoCamera.updateProjectionMatrix();
  renderer.setSize(w, h);
  requestRender();
});
resizeObserver.observe(viewport);

requestRender();
