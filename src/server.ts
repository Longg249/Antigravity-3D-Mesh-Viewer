import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import fs from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const APP_URI = 'ui://mesh-viewer/app.html';
const SUPPORTED_EXTS = new Set(['.stl', '.3mf', '.obj', '.ply', '.glb', '.gltf']);
const DEFAULT_CHUNK_SIZE = 4 * 1024 * 1024; // 4 MiB chunks
const MAX_CHUNK_SIZE = 8 * 1024 * 1024;

function getAppHtmlPath(): string {
  if (process.env.MESH_VIEWER_APP_HTML) {
    return process.env.MESH_VIEWER_APP_HTML;
  }
  return path.join(__dirname, 'app.html');
}

function getQuickDirs(): Array<{ label: string; path: string }> {
  const home = os.homedir();
  const candidates = [
    { label: 'Desktop', path: path.join(home, 'Desktop') },
    { label: 'Downloads', path: path.join(home, 'Downloads') },
    { label: 'Documents', path: path.join(home, 'Documents') },
    { label: 'Home', path: home },
  ];
  const cwd = process.cwd();
  if (cwd && !candidates.some((c) => c.path.toLowerCase() === cwd.toLowerCase())) {
    candidates.unshift({ label: 'Workspace', path: cwd });
  }
  return candidates.filter((c) => existsSync(c.path));
}

async function listDirectory(dirPath: string) {
  const resolved = path.resolve(dirPath);
  const entries = await fs.readdir(resolved, { withFileTypes: true });
  const files: Array<{ name: string; path: string; ext: string; size: number; mtimeMs: number }> = [];
  const dirs: Array<{ name: string; path: string }> = [];

  for (const entry of entries) {
    if (entry.name.startsWith('.')) continue;
    const fullPath = path.join(resolved, entry.name);
    if (entry.isDirectory()) {
      dirs.push({ name: entry.name, path: fullPath });
    } else if (entry.isFile()) {
      const ext = path.extname(entry.name).toLowerCase();
      if (SUPPORTED_EXTS.has(ext)) {
        try {
          const stat = await fs.stat(fullPath);
          files.push({
            name: entry.name,
            path: fullPath,
            ext: ext.slice(1),
            size: stat.size,
            mtimeMs: stat.mtimeMs,
          });
        } catch {
          // Skip unreadable files
        }
      }
    }
  }

  dirs.sort((a, b) => a.name.localeCompare(b.name));
  files.sort((a, b) => b.mtimeMs - a.mtimeMs);

  const parent = path.dirname(resolved);
  return {
    dir: resolved,
    parentDir: parent !== resolved ? parent : null,
    dirs: dirs.slice(0, 60),
    files: files.slice(0, 200),
  };
}

const server = new McpServer({
  name: 'mesh-viewer',
  version: '1.0.0',
});

// UI Resource
server.registerResource(
  'mesh-viewer-app',
  APP_URI,
  {
    title: '3D Mesh Viewer App',
    description: 'Interactive 3D viewer for .stl and .3mf files',
    mimeType: 'text/html;profile=mcp-app',
    _meta: {
      ui: {
        prefersBorder: false,
      },
    },
  },
  async () => {
    const htmlPath = getAppHtmlPath();
    const html = await fs.readFile(htmlPath, 'utf-8');
    return {
      contents: [
        {
          uri: APP_URI,
          mimeType: 'text/html;profile=mcp-app',
          text: html,
        },
      ],
    };
  },
);

// Main user/model-facing tool (also registered as aux_pane and global entrypoints)
server.registerTool(
  'open_mesh_viewer',
  {
    title: '3D Mesh Viewer',
    description:
      'Open the interactive 3D viewer for .3mf and .stl files inside Antigravity. Optionally pass a file path (.stl or .3mf) to load immediately, or a folder path to browse.',
    inputSchema: {
      path: z
        .string()
        .optional()
        .describe('Optional path to a .3mf or .stl file to open immediately, or a directory to browse.'),
    },
    _meta: {
      ui: {
        resourceUri: APP_URI,
      },
      'com.google.antigravity/ui': {
        entrypoints: [
          { type: 'aux_pane', title: '3D Viewer' },
          { type: 'global', title: '3D Viewer' },
        ],
      },
    },
  },
  async ({ path: inputPath }) => {
    const quickDirs = getQuickDirs();
    let initialFile: string | null = null;
    let initialDir: string = quickDirs[0]?.path ?? os.homedir();
    let error: string | null = null;

    if (inputPath && inputPath.trim()) {
      const cleaned = inputPath.trim().replace(/^["']|["']$/g, '');
      const resolved = path.resolve(cleaned);
      try {
        const stat = await fs.stat(resolved);
        if (stat.isDirectory()) {
          initialDir = resolved;
        } else if (stat.isFile()) {
          const ext = path.extname(resolved).toLowerCase();
          if (SUPPORTED_EXTS.has(ext)) {
            initialFile = resolved;
            initialDir = path.dirname(resolved);
          } else {
            error = `Unsupported file extension "${ext}". Only .stl and .3mf are supported.`;
          }
        }
      } catch {
        error = `Path not found: ${resolved}`;
      }
    }

    const summary = initialFile
      ? `Opened 3D Mesh Viewer with ${path.basename(initialFile)} (${initialFile}).`
      : error
        ? `Opened 3D Mesh Viewer. Note: ${error}`
        : `Opened 3D Mesh Viewer. Drop a .3mf or .stl file, click Open, or browse local folders.`;

    return {
      content: [{ type: 'text', text: summary }],
      structuredContent: {
        initialFile,
        initialDir,
        quickDirs,
        error,
      },
    };
  },
);

// App-only tool: read a .stl or .3mf file in chunks (avoids 1 MiB trajectory cap & handles large meshes)
server.registerTool(
  'app_read_mesh_file',
  {
    title: 'Read Mesh File Chunk',
    description: 'App-only tool to read binary chunks of a .stl or .3mf file.',
    inputSchema: {
      path: z.string().describe('Absolute or relative path to the .stl or .3mf file'),
      offset: z.number().int().min(0).optional().describe('Byte offset to start reading from'),
      chunkSize: z.number().int().min(1024).max(MAX_CHUNK_SIZE).optional().describe('Bytes to read in this chunk'),
    },
    _meta: {
      ui: {
        visibility: ['app'],
      },
    },
  },
  async ({ path: filePath, offset = 0, chunkSize = DEFAULT_CHUNK_SIZE }) => {
    const cleaned = filePath.trim().replace(/^["']|["']$/g, '');
    const resolved = path.resolve(cleaned);
    const ext = path.extname(resolved).toLowerCase();
    if (!SUPPORTED_EXTS.has(ext)) {
      return {
        isError: true,
        content: [{ type: 'text', text: `Unsupported file type: ${ext}. Expected .stl or .3mf.` }],
      };
    }

    const stat = await fs.stat(resolved);
    if (!stat.isFile()) {
      return {
        isError: true,
        content: [{ type: 'text', text: `Not a file: ${resolved}` }],
      };
    }

    const totalSize = stat.size;
    const toRead = Math.max(0, Math.min(chunkSize, totalSize - offset));
    const buffer = Buffer.alloc(toRead);

    if (toRead > 0) {
      const handle = await fs.open(resolved, 'r');
      try {
        await handle.read(buffer, 0, toRead, offset);
      } finally {
        await handle.close();
      }
    }

    const hasMore = offset + toRead < totalSize;
    return {
      content: [{ type: 'text', text: `Read ${toRead} bytes of ${path.basename(resolved)}` }],
      structuredContent: {
        path: resolved,
        name: path.basename(resolved),
        ext: ext.slice(1),
        totalSize,
        offset,
        length: toRead,
        hasMore,
        base64: buffer.toString('base64'),
      },
    };
  },
);

// App-only tool: browse folders for .stl and .3mf files
server.registerTool(
  'app_list_mesh_files',
  {
    title: 'List Mesh Files',
    description: 'App-only tool to list .stl and .3mf files and subdirectories in a directory.',
    inputSchema: {
      dir: z.string().optional().describe('Directory path to list'),
    },
    _meta: {
      ui: {
        visibility: ['app'],
      },
    },
  },
  async ({ dir }) => {
    const target = dir && dir.trim() ? dir.trim().replace(/^["']|["']$/g, '') : os.homedir();
    const resolved = path.resolve(target);

    try {
      const stat = await fs.stat(resolved);
      if (stat.isFile()) {
        const ext = path.extname(resolved).toLowerCase();
        if (SUPPORTED_EXTS.has(ext)) {
          return {
            content: [{ type: 'text', text: `Resolved file: ${resolved}` }],
            structuredContent: {
              isFile: true,
              filePath: resolved,
              dir: path.dirname(resolved),
              parentDir: null,
              dirs: [],
              files: [],
            },
          };
        }
      }
      const listing = await listDirectory(resolved);
      return {
        content: [{ type: 'text', text: `Listed ${listing.files.length} mesh files in ${listing.dir}` }],
        structuredContent: {
          isFile: false,
          ...listing,
        },
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      return {
        isError: true,
        content: [{ type: 'text', text: `Cannot open "${resolved}": ${msg}` }],
      };
    }
  },
);

async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

main().catch((err) => {
  console.error('[mesh-viewer] fatal:', err);
  process.exit(1);
});
