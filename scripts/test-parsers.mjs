import { zipSync, strToU8 } from 'fflate';
import { performance } from 'node:perf_hooks';
import { parseSTL, parse3MF } from '../src/ui/parsers.ts';

function assert(cond, msg) {
  if (!cond) throw new Error(`ASSERTION FAILED: ${msg}`);
}

function countTris(group) {
  let tris = 0;
  let meshes = 0;
  group.traverse((o) => {
    if (o.isMesh) {
      meshes++;
      const g = o.geometry;
      tris += g.index ? g.index.count / 3 : g.attributes.position.count / 3;
    }
  });
  return { tris, meshes };
}

function makeBinarySTL(numFaces, headerText = 'binary stl', extraBytes = 0) {
  const buf = new ArrayBuffer(84 + numFaces * 50 + extraBytes);
  const u8 = new Uint8Array(buf);
  for (let i = 0; i < Math.min(80, headerText.length); i++) {
    u8[i] = headerText.charCodeAt(i);
  }
  const view = new DataView(buf);
  view.setUint32(80, numFaces, true);
  let off = 84;
  for (let i = 0; i < numFaces; i++) {
    view.setFloat32(off, 0, true);
    view.setFloat32(off + 4, 0, true);
    view.setFloat32(off + 8, 1, true);
    view.setFloat32(off + 12, i * 0.01, true);
    view.setFloat32(off + 16, 0, true);
    view.setFloat32(off + 20, 0, true);
    view.setFloat32(off + 24, i * 0.01 + 1, true);
    view.setFloat32(off + 28, 0, true);
    view.setFloat32(off + 32, 0, true);
    view.setFloat32(off + 36, i * 0.01, true);
    view.setFloat32(off + 40, 1, true);
    view.setFloat32(off + 44, 0, true);
    off += 50;
  }
  return buf;
}

// 1. Binary STL starting with "solid " + extra trailing bytes (classic STLLoader failure case!)
{
  const buf = makeBinarySTL(100, 'solid exported_by_cad', 12);
  const g = parseSTL(buf);
  const { tris } = countTris(g);
  assert(tris === 100, `Expected 100 tris for binary STL with solid header + padding, got ${tris}`);
  console.log('PASS: Binary STL with "solid " header + trailing padding');
}

// 2. ASCII STL
{
  const ascii = `solid test
  facet normal 0 0 1
    outer loop
      vertex 0 0 0
      vertex 10.5 -2.3e-1 0
      vertex 0 10 0
    endloop
  endfacet
endsolid test`;
  const buf = new TextEncoder().encode(ascii).buffer;
  const g = parseSTL(buf);
  const { tris } = countTris(g);
  assert(tris === 1, `Expected 1 tri for ASCII STL, got ${tris}`);
  console.log('PASS: ASCII STL');
}

// 3. Bambu Studio / MakerWorld 3MF Production Extension + huge dummy PNG + namespace prefixes
{
  const rootModel = `<?xml version="1.0" encoding="UTF-8"?>
<model unit="millimeter" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02" xmlns:p="http://schemas.microsoft.com/3dmanufacturing/production/2015/06">
  <resources>
    <object id="2" type="model">
      <components>
        <component p:path="/3D/Objects/object_1.model" objectid="1" transform="1 0 0 0 1 0 0 0 1 10 20 0"/>
      </components>
    </object>
  </resources>
  <build>
    <item objectid="2" transform="1 0 0 0 1 0 0 0 1 0 0 0"/>
  </build>
</model>`;

  const partModel = `<?xml version="1.0" encoding="UTF-8"?>
<m:model xmlns:m="http://schemas.microsoft.com/3dmanufacturing/core/2015/02">
  <m:resources>
    <m:object id="1" type="model">
      <m:mesh>
        <m:vertices>
          <m:vertex x="0" y="0" z="0"/>
          <m:vertex x="10" y="0" z="0"/>
          <m:vertex x="10" y="10" z="0"/>
          <m:vertex x="0" y="10" z="10"/>
        </m:vertices>
        <m:triangles>
          <m:triangle v1="0" v2="1" v3="2"/>
          <m:triangle v1="0" v2="2" v3="3"/>
        </m:triangles>
      </m:mesh>
    </m:object>
  </m:resources>
</m:model>`;

  const dummyPng = new Uint8Array(2 * 1024 * 1024); // 2 MB dummy plate image
  const zipped = zipSync({
    '3D/3dmodel.model': strToU8(rootModel),
    '3D/Objects/object_1.model': strToU8(partModel),
    'Metadata/plate_1.png': dummyPng,
  });
  const g = parse3MF(zipped.buffer);
  const { tris, meshes } = countTris(g);
  assert(tris === 2 && meshes === 1, `Expected 2 tris / 1 mesh for Bambu 3MF, got ${tris}/${meshes}`);
  console.log('PASS: Bambu Production Extension 3MF + XML namespaces + skipped dummy PNG');
}

// 4. Benchmark: 200,000-triangle Binary STL
{
  const buf = makeBinarySTL(200_000);
  const t0 = performance.now();
  const g = parseSTL(buf);
  const ms = (performance.now() - t0).toFixed(1);
  const { tris } = countTris(g);
  assert(tris === 200_000, `Expected 200000 tris, got ${tris}`);
  console.log(`BENCH: 200,000-tri Binary STL (${(buf.byteLength / 1024 / 1024).toFixed(1)} MB) parsed in ${ms} ms`);
}

// 5. Benchmark: 200,000-triangle 3MF
{
  const vertLines = [];
  for (let i = 0; i < 100_002; i++) {
    vertLines.push(`<vertex x="${(i % 500) * 0.1}" y="${Math.floor(i / 500) * 0.1}" z="${(i % 7) * 0.1}"/>`);
  }
  const triLines = [];
  for (let i = 0; i < 200_000; i++) {
    const a = i % 100_000;
    triLines.push(`<triangle v1="${a}" v2="${a + 1}" v3="${a + 2}"/>`);
  }
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<model unit="millimeter">
  <resources>
    <object id="1" type="model">
      <mesh>
        <vertices>${vertLines.join('\n')}</vertices>
        <triangles>${triLines.join('\n')}</triangles>
      </mesh>
    </object>
  </resources>
  <build><item objectid="1"/></build>
</model>`;
  const zipped = zipSync({ '3D/3dmodel.model': strToU8(xml) });
  const t0 = performance.now();
  const g = parse3MF(zipped.buffer);
  const ms = (performance.now() - t0).toFixed(1);
  const { tris } = countTris(g);
  assert(tris === 200_000, `Expected 200000 tris for 3MF, got ${tris}`);
  console.log(`BENCH: 200,000-tri 3MF (${(zipped.byteLength / 1024 / 1024).toFixed(1)} MB zip, ${(xml.length / 1024 / 1024).toFixed(1)} MB XML) parsed in ${ms} ms`);
}
