import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { zipSync, strToU8 } from 'fflate';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');
const extDir = path.join(rootDir, 'ide-extension');
const distDir = path.join(rootDir, 'dist');

const pkg = JSON.parse(fs.readFileSync(path.join(extDir, 'package.json'), 'utf-8'));
const appHtml = fs.readFileSync(path.join(distDir, 'app.html'));
const extensionJs = fs.readFileSync(path.join(extDir, 'extension.js'));
const packageJson = fs.readFileSync(path.join(extDir, 'package.json'));

const contentTypesXml = `<?xml version="1.0" encoding="utf-8"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension=".json" ContentType="application/json"/>
  <Default Extension=".js" ContentType="application/javascript"/>
  <Default Extension=".html" ContentType="text/html"/>
  <Default Extension=".vsixmanifest" ContentType="text/xml"/>
</Types>`;

const vsixManifest = `<?xml version="1.0" encoding="utf-8"?>
<PackageManifest Version="2.0.0" xmlns="http://schemas.microsoft.com/developer/vsx-schema/2011" xmlns:d="http://schemas.microsoft.com/developer/vsx-schema-design/2011">
  <Metadata>
    <Identity Language="en-US" Id="${pkg.name}" Version="${pkg.version}" Publisher="${pkg.publisher}" />
    <DisplayName>${pkg.displayName}</DisplayName>
    <Description xml:space="preserve">${pkg.description}</Description>
    <Tags>stl,3mf,3d,mesh,viewer</Tags>
    <Categories>Visualization</Categories>
    <GalleryFlags>Public</GalleryFlags>
  </Metadata>
  <Installation>
    <InstallationTarget Id="Microsoft.VisualStudio.Code"/>
  </Installation>
  <Dependencies/>
  <Assets>
    <Asset Type="Microsoft.VisualStudio.Code.Manifest" Path="extension/package.json" Addressable="true" />
  </Assets>
</PackageManifest>`;

const zipped = zipSync({
  '[Content_Types].xml': strToU8(contentTypesXml),
  'extension.vsixmanifest': strToU8(vsixManifest),
  'extension/package.json': new Uint8Array(packageJson),
  'extension/extension.js': new Uint8Array(extensionJs),
  'extension/media/app.html': new Uint8Array(appHtml),
});

const outPath = path.join(distDir, `${pkg.publisher}.${pkg.name}-${pkg.version}.vsix`);
fs.writeFileSync(outPath, zipped);
console.log(`Packed VSIX: ${outPath} (${zipped.byteLength} bytes)`);
