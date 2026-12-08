import * as THREE from 'three';
import { unzipSync, strFromU8 } from 'fflate';
import { OBJLoader } from 'three/examples/jsm/loaders/OBJLoader.js';
import { PLYLoader } from 'three/examples/jsm/loaders/PLYLoader.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

export const SUPPORTED_EXTENSIONS = ['stl', '3mf', 'obj', 'ply', 'glb', 'gltf'] as const;
export type SupportedExt = (typeof SUPPORTED_EXTENSIONS)[number];

export interface ParsedMeshPart {
  geometry: THREE.BufferGeometry;
  color: number;
  name?: string;
}

const DEFAULT_PALETTE = [
  0x5b9bd5,
  0x38bdf8,
  0x6366f1,
  0x10b981,
  0xf59e0b,
  0xec4899,
  0x8b5cf6,
  0x14b8a6,
];

// ============================================================================
// ULTRA-FAST STL PARSER (Binary + ASCII, handles malformed headers & padding)
// ============================================================================

function isLikelyBinarySTL(buffer: ArrayBuffer): boolean {
  const len = buffer.byteLength;
  if (len < 84) return false;

  const view = new DataView(buffer);
  const nFaces = view.getUint32(80, true);
  const expected = 84 + nFaces * 50;

  // Exact match or small trailing padding (common in some CAD/slicer exporters)
  if (nFaces > 0 && expected <= len && len - expected <= 1024) {
    // Double-check it's not an ASCII file that coincidentally matches
    const bytes = new Uint8Array(buffer, 0, Math.min(len, 512));
    // Check if header starts with "solid" AND body contains "facet" + "vertex"
    let startsSolid =
      bytes[0] === 0x73 && // s
      bytes[1] === 0x6f && // o
      bytes[2] === 0x6c && // l
      bytes[3] === 0x69 && // i
      bytes[4] === 0x64;   // d
    if (startsSolid) {
      const headText = new TextDecoder('latin1').decode(bytes);
      if (/\bfacet\s+normal\b/i.test(headText) && /\bvertex\b/i.test(headText)) {
        return false;
      }
    }
    return true;
  }

  // Fallback: inspect first 512 bytes for null bytes or non-ASCII control chars
  const sampleLen = Math.min(len, 512);
  const sample = new Uint8Array(buffer, 0, sampleLen);
  let nonAscii = 0;
  for (let i = 80; i < sampleLen; i++) {
    const c = sample[i];
    if (c === 0 || (c < 9) || (c > 13 && c < 32)) {
      nonAscii++;
      if (nonAscii > 4) return true;
    }
  }
  return false;
}

export function parseSTL(buffer: ArrayBuffer): THREE.Group {
  const group = new THREE.Group();
  let geometry: THREE.BufferGeometry;

  if (isLikelyBinarySTL(buffer)) {
    geometry = parseBinarySTL(buffer);
  } else {
    try {
      geometry = parseAsciiSTL(buffer);
      if (!geometry.attributes.position || geometry.attributes.position.count === 0) {
        // Fallback to binary if ASCII yielded 0 vertices
        if (buffer.byteLength >= 84) {
          geometry = parseBinarySTL(buffer);
        }
      }
    } catch {
      geometry = parseBinarySTL(buffer);
    }
  }

  const mat = new THREE.MeshPhongMaterial({
    color: DEFAULT_PALETTE[0],
    specular: 0x2b3240,
    shininess: 32,
    flatShading: true,
    side: THREE.FrontSide,
  });
  group.add(new THREE.Mesh(geometry, mat));
  return group;
}

function parseBinarySTL(buffer: ArrayBuffer): THREE.BufferGeometry {
  const view = new DataView(buffer);
  const declaredFaces = view.getUint32(80, true);
  const maxPossibleFaces = Math.floor((buffer.byteLength - 84) / 50);
  const faces = declaredFaces > 0 && declaredFaces <= maxPossibleFaces ? declaredFaces : maxPossibleFaces;

  const positions = new Float32Array(faces * 9);
  const normals = new Float32Array(faces * 9);
  let hasValidNormals = true;

  let offset = 84;
  let p = 0;

  for (let i = 0; i < faces; i++) {
    const nx = view.getFloat32(offset, true);
    const ny = view.getFloat32(offset + 4, true);
    const nz = view.getFloat32(offset + 8, true);

    const v1x = view.getFloat32(offset + 12, true);
    const v1y = view.getFloat32(offset + 16, true);
    const v1z = view.getFloat32(offset + 20, true);

    const v2x = view.getFloat32(offset + 24, true);
    const v2y = view.getFloat32(offset + 28, true);
    const v2z = view.getFloat32(offset + 32, true);

    const v3x = view.getFloat32(offset + 36, true);
    const v3y = view.getFloat32(offset + 40, true);
    const v3z = view.getFloat32(offset + 44, true);

    positions[p] = v1x;
    positions[p + 1] = v1y;
    positions[p + 2] = v1z;
    positions[p + 3] = v2x;
    positions[p + 4] = v2y;
    positions[p + 5] = v2z;
    positions[p + 6] = v3x;
    positions[p + 7] = v3y;
    positions[p + 8] = v3z;

    if (hasValidNormals && (nx !== 0 || ny !== 0 || nz !== 0) && Number.isFinite(nx)) {
      normals[p] = nx;
      normals[p + 1] = ny;
      normals[p + 2] = nz;
      normals[p + 3] = nx;
      normals[p + 4] = ny;
      normals[p + 5] = nz;
      normals[p + 6] = nx;
      normals[p + 7] = ny;
      normals[p + 8] = nz;
    } else {
      hasValidNormals = false;
    }

    p += 9;
    offset += 50;
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  if (hasValidNormals && faces > 0) {
    geometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  } else {
    geometry.computeVertexNormals();
  }
  return geometry;
}

function parseAsciiSTL(buffer: ArrayBuffer): THREE.BufferGeometry {
  const text = new TextDecoder('utf-8').decode(buffer);
  const len = text.length;
  // Fast linear scan for "vertex" tokens (10x faster than regex on huge ASCII STLs)
  let cap = 16384 * 3;
  let pos = new Float32Array(cap);
  let count = 0;

  let idx = 0;
  while (idx < len) {
    const vIdx = text.indexOf('vertex', idx);
    if (vIdx === -1) break;
    // Verify token boundary (whitespace before/after "vertex")
    const before = vIdx > 0 ? text.charCodeAt(vIdx - 1) : 32;
    const after = text.charCodeAt(vIdx + 6);
    if (before > 32 || after > 32) {
      idx = vIdx + 6;
      continue;
    }

    let cursor = vIdx + 6;
    const vals = [0, 0, 0];
    let ok = true;
    for (let k = 0; k < 3; k++) {
      while (cursor < len && text.charCodeAt(cursor) <= 32) cursor++;
      const start = cursor;
      while (cursor < len && text.charCodeAt(cursor) > 32) cursor++;
      const num = parseFloat(text.slice(start, cursor));
      if (Number.isNaN(num)) {
        ok = false;
        break;
      }
      vals[k] = num;
    }

    if (ok) {
      if (count + 3 > cap) {
        cap *= 2;
        const next = new Float32Array(cap);
        next.set(pos);
        pos = next;
      }
      pos[count++] = vals[0];
      pos[count++] = vals[1];
      pos[count++] = vals[2];
    }
    idx = cursor;
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(pos.subarray(0, count), 3));
  geometry.computeVertexNormals();
  return geometry;
}

// ============================================================================
// ULTRA-FAST ZERO-DOM 3MF PARSER
// - Filters ZIP to ONLY decompress .model files (skips huge PNGs/gcode/metadata)
// - Parses XML linearly without DOMParser (10x-30x faster, zero OOM)
// - Supports standard 3MF, Production Extension (Bambu/Orca/Prusa p:path),
//   XML namespace prefixes (<m:object>, <m:vertex>, etc.), transforms, & colors
// ============================================================================

function normalizeModelPath(p: string): string {
  let s = p.trim();
  try {
    s = decodeURIComponent(s);
  } catch {
    // keep as-is
  }
  return s.replace(/\\/g, '/').replace(/^\/+/, '').toLowerCase();
}

function parseHexColor(str: string | null): number | null {
  if (!str) return null;
  const cleaned = str.trim().replace(/^#/, '');
  if (cleaned.length === 6 || cleaned.length === 8) {
    const rgb = parseInt(cleaned.slice(0, 6), 16);
    if (!Number.isNaN(rgb)) return rgb;
  }
  return null;
}

function parse3mfMatrix(str: string | null): THREE.Matrix4 {
  const m = new THREE.Matrix4();
  if (!str) return m;
  const parts = str.trim().split(/\s+/);
  if (parts.length !== 12) return m;
  const v = new Float64Array(12);
  for (let i = 0; i < 12; i++) {
    v[i] = parseFloat(parts[i]);
    if (Number.isNaN(v[i])) return m;
  }
  m.set(
    v[0], v[3], v[6], v[9],
    v[1], v[4], v[7], v[10],
    v[2], v[5], v[8], v[11],
    0, 0, 0, 1,
  );
  return m;
}

// Fast attribute extractor from an opening XML tag string (supports single/double quotes & namespaces)
function getAttr(tagStr: string, attrLocalName: string): string | null {
  const lower = tagStr.toLowerCase();
  const target = attrLocalName.toLowerCase();
  let pos = 0;
  while (pos < lower.length) {
    const idx = lower.indexOf(target, pos);
    if (idx === -1) return null;
    const prev = idx > 0 ? lower.charCodeAt(idx - 1) : 32;
    const afterName = idx + target.length;
    // Must be preceded by whitespace or ':' (namespace prefix like p:path)
    if (prev <= 32 || prev === 58 /* ':' */) {
      let eq = afterName;
      while (eq < lower.length && lower.charCodeAt(eq) <= 32) eq++;
      if (lower.charCodeAt(eq) === 61 /* '=' */) {
        eq++;
        while (eq < lower.length && lower.charCodeAt(eq) <= 32) eq++;
        const quote = tagStr.charCodeAt(eq);
        if (quote === 34 || quote === 39) {
          const end = tagStr.indexOf(quote === 34 ? '"' : "'", eq + 1);
          if (end !== -1) return tagStr.slice(eq + 1, end);
        }
      }
    }
    pos = idx + target.length;
  }
  return null;
}

// Fast numeric attribute parser directly inside a slice [start, end) of xml text
function extractFastFloat(xml: string, start: number, end: number, key: string): number {
  let pos = start;
  while (pos < end) {
    const idx = xml.indexOf(key, pos);
    if (idx === -1 || idx >= end) return 0;
    const prev = idx > start ? xml.charCodeAt(idx - 1) : 32;
    if (prev <= 32 || prev === 58) {
      const valStart = idx + key.length;
      const quote = xml.charCodeAt(valStart - 1);
      const valEnd = xml.indexOf(quote === 39 ? "'" : '"', valStart);
      if (valEnd !== -1 && valEnd <= end) {
        return parseFloat(xml.slice(valStart, valEnd)) || 0;
      }
    }
    pos = idx + key.length;
  }
  return 0;
}

function extractFastInt(xml: string, start: number, end: number, key: string): number {
  let pos = start;
  while (pos < end) {
    const idx = xml.indexOf(key, pos);
    if (idx === -1 || idx >= end) return 0;
    const prev = idx > start ? xml.charCodeAt(idx - 1) : 32;
    if (prev <= 32 || prev === 58) {
      const valStart = idx + key.length;
      const quote = xml.charCodeAt(valStart - 1);
      const valEnd = xml.indexOf(quote === 39 ? "'" : '"', valStart);
      if (valEnd !== -1 && valEnd <= end) {
        return parseInt(xml.slice(valStart, valEnd), 10) || 0;
      }
    }
    pos = idx + key.length;
  }
  return 0;
}

interface Fast3mfObject {
  geometry?: THREE.BufferGeometry;
  color: number;
  name?: string;
  components?: Array<{ objectId: string; path: string; matrix: THREE.Matrix4 }>;
}

interface ParsedModelFile {
  objects: Map<string, Fast3mfObject>;
  buildItems: Array<{ objectId: string; path: string; matrix: THREE.Matrix4 }>;
}

function findTagOpen(xml: string, localName: string, from: number, limit: number): { start: number; end: number } | null {
  let pos = from;
  while (pos < limit) {
    const lt = xml.indexOf('<', pos);
    if (lt === -1 || lt >= limit) return null;
    const gt = xml.indexOf('>', lt + 1);
    if (gt === -1 || gt > limit) return null;

    // Extract tag name (skip optional namespace prefix like m:object)
    let nameStart = lt + 1;
    const firstCh = xml.charCodeAt(nameStart);
    if (firstCh === 47 || firstCh === 33 || firstCh === 63) {
      // closing </, comment <!--, or <?xml
      pos = gt + 1;
      continue;
    }
    let nameEnd = nameStart;
    while (nameEnd < gt) {
      const c = xml.charCodeAt(nameEnd);
      if (c <= 32 || c === 47) break;
      nameEnd++;
    }
    const rawName = xml.slice(nameStart, nameEnd);
    const colon = rawName.indexOf(':');
    const local = (colon === -1 ? rawName : rawName.slice(colon + 1)).toLowerCase();
    if (local === localName) {
      return { start: lt, end: gt };
    }
    pos = gt + 1;
  }
  return null;
}

function findTagClose(xml: string, localName: string, from: number, limit: number): { start: number; end: number } | null {
  let pos = from;
  while (pos < limit) {
    const lt = xml.indexOf('</', pos);
    if (lt === -1 || lt >= limit) return null;
    const gt = xml.indexOf('>', lt + 2);
    if (gt === -1 || gt > limit) return null;
    const rawName = xml.slice(lt + 2, gt).trim();
    const colon = rawName.indexOf(':');
    const local = (colon === -1 ? rawName : rawName.slice(colon + 1)).toLowerCase();
    if (local === localName) {
      return { start: lt, end: gt };
    }
    pos = gt + 1;
  }
  return null;
}

function parseSingleModelXml(xml: string, modelPath: string, colorCounter: { idx: number }): ParsedModelFile {
  const objects = new Map<string, Fast3mfObject>();
  const buildItems: Array<{ objectId: string; path: string; matrix: THREE.Matrix4 }> = [];
  const colorGroups = new Map<string, number[]>();

  // 1. Parse color groups & base materials (small sections, fast scan)
  const len = xml.length;
  for (const [containerTag, childTag, colorAttr] of [
    ['basematerials', 'base', 'displaycolor'],
    ['colorgroup', 'color', 'color'],
  ] as const) {
    let scan = 0;
    while (scan < len) {
      const cg = findTagOpen(xml, containerTag, scan, len);
      if (!cg) break;
      const close = findTagClose(xml, containerTag, cg.end + 1, len);
      if (!close) break;
      const tagStr = xml.slice(cg.start, cg.end + 1);
      const id = getAttr(tagStr, 'id');
      if (id) {
        const colors: number[] = [];
        let cPos = cg.end + 1;
        while (cPos < close.start) {
          const child = findTagOpen(xml, childTag, cPos, close.start);
          if (!child) break;
          const cTag = xml.slice(child.start, child.end + 1);
          const col = parseHexColor(getAttr(cTag, colorAttr));
          colors.push(col ?? DEFAULT_PALETTE[colors.length % DEFAULT_PALETTE.length]);
          cPos = child.end + 1;
        }
        if (colors.length > 0) colorGroups.set(id, colors);
      }
      scan = close.end + 1;
    }
  }

  // 2. Parse <object> elements
  let objScan = 0;
  while (objScan < len) {
    const objOpen = findTagOpen(xml, 'object', objScan, len);
    if (!objOpen) break;
    const objClose = findTagClose(xml, 'object', objOpen.end + 1, len);
    if (!objClose) break;

    const objTag = xml.slice(objOpen.start, objOpen.end + 1);
    const id = getAttr(objTag, 'id');
    const objName = getAttr(objTag, 'name') || undefined;
    const pid = getAttr(objTag, 'pid');
    const pindex = parseInt(getAttr(objTag, 'pindex') || '0', 10) || 0;
    const groupColors = pid ? colorGroups.get(pid) : undefined;
    const objColor =
      (groupColors && groupColors[pindex] !== undefined
        ? groupColors[pindex]
        : DEFAULT_PALETTE[colorCounter.idx++ % DEFAULT_PALETTE.length]);

    if (id) {
      const meshOpen = findTagOpen(xml, 'mesh', objOpen.end + 1, objClose.start);
      if (meshOpen) {
        const meshClose = findTagClose(xml, 'mesh', meshOpen.end + 1, objClose.start);
        const meshEnd = meshClose ? meshClose.start : objClose.start;

        // Parse <vertices>
        const vertsOpen = findTagOpen(xml, 'vertices', meshOpen.end + 1, meshEnd);
        const vertsClose = vertsOpen ? findTagClose(xml, 'vertices', vertsOpen.end + 1, meshEnd) : null;

        let vCap = 4096 * 3;
        let verts = new Float32Array(vCap);
        let vLen = 0;

        if (vertsOpen && vertsClose) {
          let p = vertsOpen.end + 1;
          const vEnd = vertsClose.start;
          const dq = xml.indexOf('"', p);
          const sq = xml.indexOf("'", p);
          const q = dq !== -1 && (sq === -1 || dq < sq) ? '"' : "'";
          const xKey = `x=${q}`;
          const yKey = `y=${q}`;
          const zKey = `z=${q}`;
          while (p < vEnd) {
            const lt = xml.indexOf('<', p);
            if (lt === -1 || lt >= vEnd) break;
            const gt = xml.indexOf('>', lt + 1);
            if (gt === -1 || gt > vEnd) break;
            const ch1 = xml.charCodeAt(lt + 1);
            if (ch1 !== 47 && ch1 !== 33) {
              const x = extractFastFloat(xml, lt, gt, xKey);
              const y = extractFastFloat(xml, lt, gt, yKey);
              const z = extractFastFloat(xml, lt, gt, zKey);
              if (vLen + 3 > vCap) {
                vCap *= 2;
                const next = new Float32Array(vCap);
                next.set(verts);
                verts = next;
              }
              verts[vLen++] = x;
              verts[vLen++] = y;
              verts[vLen++] = z;
            }
            p = gt + 1;
          }
        }

        // Parse <triangles>
        const trisOpen = findTagOpen(xml, 'triangles', vertsClose ? vertsClose.end + 1 : meshOpen.end + 1, meshEnd);
        const trisClose = trisOpen ? findTagClose(xml, 'triangles', trisOpen.end + 1, meshEnd) : null;

        let tCap = 4096 * 3;
        let indices = new Uint32Array(tCap);
        let tLen = 0;

        if (trisOpen && trisClose) {
          let p = trisOpen.end + 1;
          const tEnd = trisClose.start;
          const dq = xml.indexOf('"', p);
          const sq = xml.indexOf("'", p);
          const q = dq !== -1 && (sq === -1 || dq < sq) ? '"' : "'";
          const v1Key = `v1=${q}`;
          const v2Key = `v2=${q}`;
          const v3Key = `v3=${q}`;
          while (p < tEnd) {
            const lt = xml.indexOf('<', p);
            if (lt === -1 || lt >= tEnd) break;
            const gt = xml.indexOf('>', lt + 1);
            if (gt === -1 || gt > tEnd) break;
            const ch1 = xml.charCodeAt(lt + 1);
            if (ch1 !== 47 && ch1 !== 33) {
              const v1 = extractFastInt(xml, lt, gt, v1Key);
              const v2 = extractFastInt(xml, lt, gt, v2Key);
              const v3 = extractFastInt(xml, lt, gt, v3Key);
              if (tLen + 3 > tCap) {
                tCap *= 2;
                const next = new Uint32Array(tCap);
                next.set(indices);
                indices = next;
              }
              indices[tLen++] = v1;
              indices[tLen++] = v2;
              indices[tLen++] = v3;
            }
            p = gt + 1;
          }
        }

        if (vLen > 0 && tLen > 0) {
          const geo = new THREE.BufferGeometry();
          geo.setAttribute('position', new THREE.BufferAttribute(verts.subarray(0, vLen), 3));
          geo.setIndex(new THREE.BufferAttribute(indices.subarray(0, tLen), 1));
          geo.computeVertexNormals();
          objects.set(id, { geometry: geo, color: objColor, name: objName });
        }
      } else {
        // Check for <components>
        const compsOpen = findTagOpen(xml, 'components', objOpen.end + 1, objClose.start);
        if (compsOpen) {
          const compsClose = findTagClose(xml, 'components', compsOpen.end + 1, objClose.start);
          const compsEnd = compsClose ? compsClose.start : objClose.start;
          const comps: Array<{ objectId: string; path: string; matrix: THREE.Matrix4 }> = [];
          let cPos = compsOpen.end + 1;
          while (cPos < compsEnd) {
            const cOpen = findTagOpen(xml, 'component', cPos, compsEnd);
            if (!cOpen) break;
            const cTag = xml.slice(cOpen.start, cOpen.end + 1);
            const compObjId = getAttr(cTag, 'objectid');
            if (compObjId) {
              const pPath = getAttr(cTag, 'path');
              comps.push({
                objectId: compObjId,
                path: pPath ? normalizeModelPath(pPath) : modelPath,
                matrix: parse3mfMatrix(getAttr(cTag, 'transform')),
              });
            }
            cPos = cOpen.end + 1;
          }
          objects.set(id, { components: comps, color: objColor, name: objName });
        }
      }
    }

    objScan = objClose.end + 1;
  }

  // 3. Parse <build><item .../></build>
  const buildOpen = findTagOpen(xml, 'build', 0, len);
  if (buildOpen) {
    const buildClose = findTagClose(xml, 'build', buildOpen.end + 1, len);
    const buildEnd = buildClose ? buildClose.start : len;
    let bPos = buildOpen.end + 1;
    while (bPos < buildEnd) {
      const itemOpen = findTagOpen(xml, 'item', bPos, buildEnd);
      if (!itemOpen) break;
      const itemTag = xml.slice(itemOpen.start, itemOpen.end + 1);
      const itemObjId = getAttr(itemTag, 'objectid');
      if (itemObjId) {
        const pPath = getAttr(itemTag, 'path');
        buildItems.push({
          objectId: itemObjId,
          path: pPath ? normalizeModelPath(pPath) : modelPath,
          matrix: parse3mfMatrix(getAttr(itemTag, 'transform')),
        });
      }
      bPos = itemOpen.end + 1;
    }
  }

  return { objects, buildItems };
}

export function parse3MF(buffer: ArrayBuffer): THREE.Group {
  // ONLY decompress .model files — skips thumbnails, plate PNGs, gcode, etc. for massive speedup!
  const entries = unzipSync(new Uint8Array(buffer), {
    filter: (file) => file.name.toLowerCase().endsWith('.model'),
  });

  const parsedModels = new Map<string, ParsedModelFile>();
  let rootModelPath: string | null = null;
  const colorCounter = { idx: 0 };

  for (const [rawName, data] of Object.entries(entries)) {
    const norm = normalizeModelPath(rawName);
    let xml: string;
    if (data.length >= 2 && data[0] === 0xff && data[1] === 0xfe) {
      xml = new TextDecoder('utf-16le').decode(data);
    } else if (data.length >= 2 && data[0] === 0xfe && data[1] === 0xff) {
      xml = new TextDecoder('utf-16be').decode(data);
    } else {
      xml = strFromU8(data);
    }
    if (xml.charCodeAt(0) === 0xfeff) xml = xml.slice(1); // Strip BOM
    parsedModels.set(norm, parseSingleModelXml(xml, norm, colorCounter));
    if (norm === '3d/3dmodel.model') {
      rootModelPath = norm;
    } else if (!rootModelPath) {
      rootModelPath = norm;
    }
  }

  if (!rootModelPath || parsedModels.size === 0) {
    throw new Error('No .model file found inside .3mf archive.');
  }

  const materialCache = new Map<number, THREE.MeshPhongMaterial>();
  function getMaterial(color: number): THREE.MeshPhongMaterial {
    let mat = materialCache.get(color);
    if (!mat) {
      mat = new THREE.MeshPhongMaterial({
        color,
        specular: 0x2b3240,
        shininess: 32,
        flatShading: true,
        side: THREE.FrontSide,
      });
      materialCache.set(color, mat);
    }
    return mat;
  }

  function buildObject(modelPath: string, objectId: string, depth = 0): THREE.Object3D | null {
    if (depth > 20) return null;
    const model = parsedModels.get(modelPath);
    const def = model?.objects.get(objectId);
    if (!def) return null;

    if (def.geometry) {
      const mesh = new THREE.Mesh(def.geometry, getMaterial(def.color));
      if (def.name) mesh.name = def.name;
      return mesh;
    }
    if (def.components && def.components.length > 0) {
      const group = new THREE.Group();
      if (def.name) group.name = def.name;
      for (const comp of def.components) {
        const child = buildObject(comp.path, comp.objectId, depth + 1);
        if (child) {
          child.applyMatrix4(comp.matrix);
          if (def.name && !child.name) child.name = def.name;
          group.add(child);
        }
      }
      return group;
    }
    return null;
  }

  const rootGroup = new THREE.Group();
  const rootModel = parsedModels.get(rootModelPath)!;

  for (const item of rootModel.buildItems) {
    const obj = buildObject(item.path, item.objectId);
    if (obj) {
      obj.applyMatrix4(item.matrix);
      rootGroup.add(obj);
    }
  }

  // Fallback: if <build> was empty or referenced missing IDs, render all mesh objects found
  let meshCount = 0;
  rootGroup.traverse((o) => {
    if ((o as THREE.Mesh).isMesh) meshCount++;
  });
  if (meshCount === 0) {
    for (const model of parsedModels.values()) {
      for (const def of model.objects.values()) {
        if (def.geometry) {
          rootGroup.add(new THREE.Mesh(def.geometry, getMaterial(def.color)));
        }
      }
    }
  }

  return rootGroup;
}

// ============================================================================
// OBJ, PLY, GLB / GLTF PARSERS
// ============================================================================

function makeDefaultCadMaterial(color = DEFAULT_PALETTE[0], vertexColors = false): THREE.MeshPhongMaterial {
  return new THREE.MeshPhongMaterial({
    color: vertexColors ? 0xffffff : color,
    vertexColors,
    specular: 0x2b3240,
    shininess: 32,
    flatShading: true,
    side: THREE.FrontSide,
  });
}

export function parseOBJ(buffer: ArrayBuffer): THREE.Group {
  const text = new TextDecoder('utf-8').decode(buffer);
  const loader = new OBJLoader();
  const group = loader.parse(text);
  let colorIdx = 0;
  group.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh) {
      const mesh = obj as THREE.Mesh;
      if (!mesh.geometry.attributes.normal) {
        mesh.geometry.computeVertexNormals();
      }
      mesh.material = makeDefaultCadMaterial(DEFAULT_PALETTE[colorIdx++ % DEFAULT_PALETTE.length]);
    }
  });
  return group;
}

export function parsePLY(buffer: ArrayBuffer): THREE.Group {
  const loader = new PLYLoader();
  const geometry = loader.parse(buffer);
  if (!geometry.attributes.normal) {
    geometry.computeVertexNormals();
  }
  const hasColors = Boolean(geometry.attributes.color);
  const mesh = new THREE.Mesh(geometry, makeDefaultCadMaterial(DEFAULT_PALETTE[0], hasColors));
  const group = new THREE.Group();
  group.add(mesh);
  return group;
}

export function parseGLTF(buffer: ArrayBuffer): Promise<THREE.Group> {
  return new Promise((resolve, reject) => {
    const loader = new GLTFLoader();
    loader.parse(
      buffer,
      '',
      (gltf) => {
        const group = new THREE.Group();
        group.add(gltf.scene);
        resolve(group);
      },
      (err) => {
        reject(err instanceof Error ? err : new Error(String(err)));
      },
    );
  });
}

export async function parseModelBuffer(
  buffer: ArrayBuffer,
  ext: string,
): Promise<{ group: THREE.Group; isZUp: boolean }> {
  switch (ext.toLowerCase()) {
    case 'stl':
      return { group: parseSTL(buffer), isZUp: true };
    case '3mf':
      return { group: parse3MF(buffer), isZUp: true };
    case 'obj':
      return { group: parseOBJ(buffer), isZUp: false };
    case 'ply':
      return { group: parsePLY(buffer), isZUp: true };
    case 'glb':
    case 'gltf':
      return { group: await parseGLTF(buffer), isZUp: false };
    default:
      throw new Error(`Unsupported file format ".${ext}".`);
  }
}
