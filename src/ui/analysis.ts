import * as THREE from 'three';

// ============================================================================
// 1. CAD SHARP EDGES (SolidWorks / Fusion 360 style crease lines)
// ============================================================================

export function createSharpEdgesForMesh(
  mesh: THREE.Mesh,
  isLightTheme: boolean,
  clippingPlanes: THREE.Plane[] = [],
  thresholdAngle = 25,
): THREE.LineSegments {
  const edgesGeo = new THREE.EdgesGeometry(mesh.geometry, thresholdAngle);
  const mat = new THREE.LineBasicMaterial({
    color: isLightTheme ? 0x0f172a : 0x0b0e14,
    transparent: true,
    opacity: isLightTheme ? 0.65 : 0.72,
    clippingPlanes,
  });
  const lines = new THREE.LineSegments(edgesGeo, mat);
  lines.renderOrder = 2;
  return lines;
}

// ============================================================================
// 2. 3-POINT CIRCLE / DIAMETER FITTER (Hole & Boss measurement in mm)
// ============================================================================

export interface CircleFitResult {
  center: THREE.Vector3;
  normal: THREE.Vector3;
  radius: number;
  diameter: number;
}

export function fitCircle3D(
  p1: THREE.Vector3,
  p2: THREE.Vector3,
  p3: THREE.Vector3,
): CircleFitResult | null {
  const a = new THREE.Vector3().subVectors(p2, p1);
  const b = new THREE.Vector3().subVectors(p3, p1);
  const normal = new THREE.Vector3().crossVectors(a, b);
  const crossLenSq = normal.lengthSq();
  if (crossLenSq < 1e-10) return null; // Collinear points

  const aLenSq = a.lengthSq();
  const bLenSq = b.lengthSq();

  const term1 = new THREE.Vector3().crossVectors(normal, a).multiplyScalar(bLenSq);
  const term2 = new THREE.Vector3().crossVectors(b, normal).multiplyScalar(aLenSq);
  const offset = term1.add(term2).divideScalar(2 * crossLenSq);

  const center = new THREE.Vector3().addVectors(p1, offset);
  const radius = offset.length();
  normal.normalize();

  return {
    center,
    normal,
    radius,
    diameter: radius * 2,
  };
}

export function buildCircleOverlay(fit: CircleFitResult, markerRadius: number): THREE.Group {
  const group = new THREE.Group();

  // Build orthonormal basis (u, v) in circle plane
  const ref = Math.abs(fit.normal.y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0);
  const u = new THREE.Vector3().crossVectors(fit.normal, ref).normalize();
  const v = new THREE.Vector3().crossVectors(fit.normal, u).normalize();

  const segments = 64;
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i <= segments; i++) {
    const theta = (i / segments) * Math.PI * 2;
    const pt = fit.center
      .clone()
      .addScaledVector(u, Math.cos(theta) * fit.radius)
      .addScaledVector(v, Math.sin(theta) * fit.radius);
    pts.push(pt);
  }

  const ringGeo = new THREE.BufferGeometry().setFromPoints(pts);
  const ringMat = new THREE.LineBasicMaterial({ color: 0x22c55e, depthTest: false });
  const ring = new THREE.Line(ringGeo, ringMat);
  ring.renderOrder = 998;
  group.add(ring);

  // Diameter line across circle
  const dStart = fit.center.clone().addScaledVector(u, -fit.radius);
  const dEnd = fit.center.clone().addScaledVector(u, fit.radius);
  const dGeo = new THREE.BufferGeometry().setFromPoints([dStart, dEnd]);
  const dLine = new THREE.Line(dGeo, new THREE.LineBasicMaterial({ color: 0x22c55e, depthTest: false }));
  dLine.renderOrder = 998;
  group.add(dLine);

  // Center marker
  const centerDot = new THREE.Mesh(
    new THREE.SphereGeometry(markerRadius * 0.85, 12, 12),
    new THREE.MeshBasicMaterial({ color: 0x22c55e, depthTest: false }),
  );
  centerDot.position.copy(fit.center);
  centerDot.renderOrder = 999;
  group.add(centerDot);

  return group;
}

// ============================================================================
// 3. 3D PRINTING OVERHANG ANALYSIS & BUILD PLATE PRESETS
// ============================================================================

export interface BuildPlatePreset {
  id: string;
  label: string;
  w: number; // X mm
  d: number; // Y mm
  h: number; // Z mm
}

export const BUILD_PLATES: BuildPlatePreset[] = [
  { id: 'off', label: 'Off', w: 0, d: 0, h: 0 },
  { id: 'bambu_256', label: 'Bambu A1 / P1S / X1C (256×256×256)', w: 256, d: 256, h: 256 },
  { id: 'bambu_mini', label: 'Bambu A1 mini (180×180×180)', w: 180, d: 180, h: 180 },
  { id: 'ender_220', label: 'Ender 3 / Prusa (220×220×250)', w: 220, d: 220, h: 250 },
  { id: 'voron_300', label: 'Voron 300 (300×300×300)', w: 300, d: 300, h: 300 },
];

export function createBuildPlateGroup(
  preset: BuildPlatePreset,
  exceeds: boolean,
  isLightTheme: boolean,
): THREE.Group {
  const group = new THREE.Group();
  if (preset.w <= 0) return group;

  const hw = preset.w / 2;
  const hd = preset.d / 2;
  const color = exceeds ? 0xef4444 : isLightTheme ? 0x2563eb : 0x38bdf8;

  // Base plate perimeter rectangle on Y=0.05
  const basePts = [
    new THREE.Vector3(-hw, 0.05, -hd),
    new THREE.Vector3(hw, 0.05, -hd),
    new THREE.Vector3(hw, 0.05, hd),
    new THREE.Vector3(-hw, 0.05, hd),
    new THREE.Vector3(-hw, 0.05, -hd),
  ];
  const baseLine = new THREE.Line(
    new THREE.BufferGeometry().setFromPoints(basePts),
    new THREE.LineBasicMaterial({ color }),
  );
  group.add(baseLine);

  // Faint build volume wireframe box
  const boxGeo = new THREE.BoxGeometry(preset.w, preset.h, preset.d);
  const edges = new THREE.EdgesGeometry(boxGeo);
  boxGeo.dispose();
  const volLines = new THREE.LineSegments(
    edges,
    new THREE.LineBasicMaterial({
      color,
      transparent: true,
      opacity: exceeds ? 0.45 : 0.2,
    }),
  );
  volLines.position.y = preset.h / 2;
  group.add(volLines);

  return group;
}

export function buildOverhangOverlay(
  meshes: THREE.Mesh[],
  angleDeg: number,
  clippingPlanes: THREE.Plane[] = [],
): { group: THREE.Group; overhangPercent: number } {
  const group = new THREE.Group();
  // Threshold: face normal pointing down steeper than angleDeg from vertical.
  // In Three.js Y-up (build plate at Y=0), a downward face has normal.y < -sin(angleDeg).
  // Wait: overhang angle from horizontal = 90 - angleFromDown.
  // Convention in slicers (Bambu/Prusa): "45 deg overhang" means face tilted >= 45 deg from vertical,
  // i.e. normal.y < -Math.cos((90 - angleDeg) * PI / 180) = -Math.sin(angleDeg * PI / 180).
  const nyThreshold = -Math.sin((angleDeg * Math.PI) / 180);

  let totalArea = 0;
  let overhangArea = 0;

  const vA = new THREE.Vector3();
  const vB = new THREE.Vector3();
  const vC = new THREE.Vector3();
  const ab = new THREE.Vector3();
  const ac = new THREE.Vector3();
  const triNormal = new THREE.Vector3();

  for (const mesh of meshes) {
    if (!mesh.visible) continue;
    const geo = mesh.geometry;
    const pos = geo.attributes.position;
    if (!pos) continue;

    mesh.updateWorldMatrix(true, false);
    const matW = mesh.matrixWorld;
    const idx = geo.index;
    const triCount = idx ? idx.count / 3 : pos.count / 3;

    const outPos = new Float32Array(triCount * 9);
    const outCol = new Float32Array(triCount * 9);

    let w = 0;
    for (let t = 0; t < triCount; t++) {
      const i0 = idx ? idx.getX(t * 3) : t * 3;
      const i1 = idx ? idx.getX(t * 3 + 1) : t * 3 + 1;
      const i2 = idx ? idx.getX(t * 3 + 2) : t * 3 + 2;

      vA.fromBufferAttribute(pos, i0).applyMatrix4(matW);
      vB.fromBufferAttribute(pos, i1).applyMatrix4(matW);
      vC.fromBufferAttribute(pos, i2).applyMatrix4(matW);

      ab.subVectors(vB, vA);
      ac.subVectors(vC, vA);
      triNormal.crossVectors(ab, ac);
      const area2 = triNormal.length();
      if (area2 > 1e-10) {
        triNormal.divideScalar(area2);
      }
      const area = area2 * 0.5;
      totalArea += area;

      const avgY = (vA.y + vB.y + vC.y) / 3;
      const isOverhang = triNormal.y < nyThreshold && avgY > 0.35;
      if (isOverhang) overhangArea += area;

      // Red for overhang, neutral slate for safe faces
      const r = isOverhang ? 0.94 : 0.52;
      const g = isOverhang ? 0.24 : 0.58;
      const b = isOverhang ? 0.24 : 0.66;

      outPos[w] = vA.x; outPos[w + 1] = vA.y; outPos[w + 2] = vA.z;
      outPos[w + 3] = vB.x; outPos[w + 4] = vB.y; outPos[w + 5] = vB.z;
      outPos[w + 6] = vC.x; outPos[w + 7] = vC.y; outPos[w + 8] = vC.z;

      outCol[w] = r; outCol[w + 1] = g; outCol[w + 2] = b;
      outCol[w + 3] = r; outCol[w + 4] = g; outCol[w + 5] = b;
      outCol[w + 6] = r; outCol[w + 7] = g; outCol[w + 8] = b;
      w += 9;
    }

    const ohGeo = new THREE.BufferGeometry();
    ohGeo.setAttribute('position', new THREE.BufferAttribute(outPos, 3));
    ohGeo.setAttribute('color', new THREE.BufferAttribute(outCol, 3));
    const ohMat = new THREE.MeshPhongMaterial({
      vertexColors: true,
      flatShading: true,
      specular: 0x222222,
      shininess: 24,
      side: clippingPlanes.length > 0 ? THREE.DoubleSide : THREE.FrontSide,
      clippingPlanes,
    });
    const ohMesh = new THREE.Mesh(ohGeo, ohMat);
    ohMesh.matrixAutoUpdate = false;
    ohMesh.updateMatrix();
    group.add(ohMesh);
  }

  const overhangPercent = totalArea > 0 ? (overhangArea / totalArea) * 100 : 0;
  return { group, overhangPercent };
}

// ============================================================================
// 4. 3D DIMENSIONED BOUNDING BOX (X / Y / Z mm labels on edges)
// ============================================================================

function makeTextSprite(text: string, colorHex: string): THREE.Sprite {
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d')!;
  const fontSize = 28;
  ctx.font = `700 ${fontSize}px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
  const textWidth = Math.ceil(ctx.measureText(text).width);
  canvas.width = textWidth + 24;
  canvas.height = fontSize + 18;

  ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
  ctx.beginPath();
  ctx.roundRect(0, 0, canvas.width, canvas.height, 8);
  ctx.fill();
  ctx.strokeStyle = colorHex;
  ctx.lineWidth = 3;
  ctx.stroke();

  ctx.font = `700 ${fontSize}px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, canvas.width / 2, canvas.height / 2 + 1);

  const texture = new THREE.CanvasTexture(canvas);
  texture.minFilter = THREE.LinearFilter;
  const mat = new THREE.SpriteMaterial({ map: texture, depthTest: false });
  const sprite = new THREE.Sprite(mat);
  sprite.renderOrder = 995;
  sprite.userData.aspect = canvas.width / canvas.height;
  return sprite;
}

export function createDimBBoxGroup(bounds: THREE.Box3, rawSizeMm: THREE.Vector3): THREE.Group {
  const group = new THREE.Group();
  if (bounds.isEmpty()) return group;

  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  bounds.getSize(size);
  bounds.getCenter(center);

  const boxGeo = new THREE.BoxGeometry(size.x, size.y, size.z);
  const edges = new THREE.EdgesGeometry(boxGeo);
  boxGeo.dispose();
  const wire = new THREE.LineSegments(
    edges,
    new THREE.LineBasicMaterial({ color: 0x94a3b8, transparent: true, opacity: 0.7 }),
  );
  wire.position.copy(center);
  group.add(wire);

  const maxDim = Math.max(size.x, size.y, size.z, 10);
  const labelH = maxDim * 0.075;
  const pad = maxDim * 0.04;

  // X dimension (along front-bottom edge)
  const spX = makeTextSprite(`X: ${rawSizeMm.x.toFixed(1)} mm`, '#ef4444');
  spX.scale.set(labelH * spX.userData.aspect, labelH, 1);
  spX.position.set(center.x, bounds.min.y + labelH * 0.3, bounds.max.z + pad);
  group.add(spX);

  // Y dimension (depth along right-bottom edge in Three.js Z)
  const spY = makeTextSprite(`Y: ${rawSizeMm.y.toFixed(1)} mm`, '#22c55e');
  spY.scale.set(labelH * spY.userData.aspect, labelH, 1);
  spY.position.set(bounds.max.x + pad, bounds.min.y + labelH * 0.3, center.z);
  group.add(spY);

  // Z dimension (height along front-right vertical edge in Three.js Y)
  const spZ = makeTextSprite(`Z: ${rawSizeMm.z.toFixed(1)} mm`, '#3b82f6');
  spZ.scale.set(labelH * spZ.userData.aspect, labelH, 1);
  spZ.position.set(bounds.max.x + pad, center.y, bounds.max.z + pad);
  group.add(spZ);

  return group;
}

// ============================================================================
// 5. MESH DIAGNOSTICS (Watertight / Open Edges / Non-Manifold / Degenerate)
// ============================================================================

export interface MeshDiagnosticsResult {
  watertight: boolean;
  openEdges: number;
  nonManifoldEdges: number;
  degenerateTriangles: number;
  highlightGroup: THREE.Group;
}

export function analyzeMeshDiagnostics(meshes: THREE.Mesh[]): MeshDiagnosticsResult {
  const edgeCounts = new Map<string, number>();
  const edgeCoords = new Map<string, [number, number, number, number, number, number]>();
  let degenerateTriangles = 0;

  const vA = new THREE.Vector3();
  const vB = new THREE.Vector3();
  const vC = new THREE.Vector3();
  const ab = new THREE.Vector3();
  const ac = new THREE.Vector3();
  const cross = new THREE.Vector3();

  // Quantize to 0.001 mm so welded STL vertices match reliably
  const q = (n: number) => Math.round(n * 1000);

  for (const mesh of meshes) {
    if (!mesh.visible) continue;
    const geo = mesh.geometry;
    const pos = geo.attributes.position;
    if (!pos) continue;

    mesh.updateWorldMatrix(true, false);
    const matW = mesh.matrixWorld;
    const idx = geo.index;
    const triCount = idx ? idx.count / 3 : pos.count / 3;

    // Cap diagnostic scan at 400k triangles to keep UI responsive
    const limit = Math.min(triCount, 400_000);
    for (let t = 0; t < limit; t++) {
      const i0 = idx ? idx.getX(t * 3) : t * 3;
      const i1 = idx ? idx.getX(t * 3 + 1) : t * 3 + 1;
      const i2 = idx ? idx.getX(t * 3 + 2) : t * 3 + 2;

      vA.fromBufferAttribute(pos, i0).applyMatrix4(matW);
      vB.fromBufferAttribute(pos, i1).applyMatrix4(matW);
      vC.fromBufferAttribute(pos, i2).applyMatrix4(matW);

      ab.subVectors(vB, vA);
      ac.subVectors(vC, vA);
      cross.crossVectors(ab, ac);
      if (cross.lengthSq() < 1e-12) {
        degenerateTriangles++;
        continue;
      }

      const kA = `${q(vA.x)},${q(vA.y)},${q(vA.z)}`;
      const kB = `${q(vB.x)},${q(vB.y)},${q(vB.z)}`;
      const kC = `${q(vC.x)},${q(vC.y)},${q(vC.z)}`;

      const pairs: Array<[string, string, THREE.Vector3, THREE.Vector3]> = [
        [kA, kB, vA, vB],
        [kB, kC, vB, vC],
        [kC, kA, vC, vA],
      ];

      for (const [k1, k2, p1, p2] of pairs) {
        if (k1 === k2) continue;
        const edgeKey = k1 < k2 ? `${k1}|${k2}` : `${k2}|${k1}`;
        const prev = edgeCounts.get(edgeKey) || 0;
        edgeCounts.set(edgeKey, prev + 1);
        if (prev === 0) {
          edgeCoords.set(edgeKey, [p1.x, p1.y, p1.z, p2.x, p2.y, p2.z]);
        }
      }
    }
  }

  let openEdges = 0;
  let nonManifoldEdges = 0;
  const badPositions: number[] = [];

  for (const [key, count] of edgeCounts.entries()) {
    if (count === 1) {
      openEdges++;
      const c = edgeCoords.get(key);
      if (c && badPositions.length < 300_000) badPositions.push(...c);
    } else if (count > 2) {
      nonManifoldEdges++;
      const c = edgeCoords.get(key);
      if (c && badPositions.length < 300_000) badPositions.push(...c);
    }
  }

  const highlightGroup = new THREE.Group();
  if (badPositions.length > 0) {
    const lineGeo = new THREE.BufferGeometry();
    lineGeo.setAttribute('position', new THREE.Float32BufferAttribute(badPositions, 3));
    const lines = new THREE.LineSegments(
      lineGeo,
      new THREE.LineBasicMaterial({ color: 0xf43f5e, depthTest: false }),
    );
    lines.renderOrder = 990;
    highlightGroup.add(lines);
  }

  return {
    watertight: openEdges === 0 && nonManifoldEdges === 0,
    openEdges,
    nonManifoldEdges,
    degenerateTriangles,
    highlightGroup,
  };
}
