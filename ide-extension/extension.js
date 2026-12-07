'use strict';

const vscode = require('vscode');
const fs = require('node:fs');
const path = require('node:path');

function getThemeKind() {
  const kind = vscode.window.activeColorTheme.kind;
  return kind === vscode.ColorThemeKind.Light || kind === vscode.ColorThemeKind.HighContrastLight
    ? 'light'
    : 'dark';
}

class MeshEditorProvider {
  constructor(context) {
    this.context = context;
  }

  openCustomDocument(uri) {
    return { uri, dispose: () => {} };
  }

  async resolveCustomEditor(document, webviewPanel) {
    const webview = webviewPanel.webview;
    const localRoots = [this.context.extensionUri];
    if (document.uri.scheme === 'file') {
      localRoots.push(vscode.Uri.file(path.dirname(document.uri.fsPath)));
    }

    webview.options = {
      enableScripts: true,
      localResourceRoots: localRoots,
    };

    const htmlPath = path.join(this.context.extensionPath, 'media', 'app.html');
    const rawHtml = fs.readFileSync(htmlPath, 'utf-8');
    const cspMeta = `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src ${webview.cspSource} data: blob:; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src ${webview.cspSource} data: blob:;" />`;
    webview.html = rawHtml.replace('<head>', `<head>\n  ${cspMeta}`);

    const fileName = path.basename(document.uri.fsPath || document.uri.path);

    const sendFile = async (forceBytes = false) => {
      try {
        if (!forceBytes && document.uri.scheme === 'file') {
          let fileSize;
          try {
            fileSize = fs.statSync(document.uri.fsPath).size;
          } catch {
            fileSize = undefined;
          }
          const webviewUri = webview.asWebviewUri(document.uri).toString();
          await webview.postMessage({
            type: 'loadFile',
            fileName,
            fileUrl: webviewUri,
            fileSize,
            theme: getThemeKind(),
          });
        } else {
          const bytes = await vscode.workspace.fs.readFile(document.uri);
          await webview.postMessage({
            type: 'loadFile',
            fileName,
            bytes,
            fileSize: bytes.byteLength,
            theme: getThemeKind(),
          });
        }
      } catch (err) {
        vscode.window.showErrorMessage(
          `3D Mesh Viewer failed to open ${fileName}: ${err instanceof Error ? err.message : String(err)}`,
        );
      }
    };

    const disposables = [];

    disposables.push(
      webview.onDidReceiveMessage((msg) => {
        if (!msg || typeof msg !== 'object') return;
        if (msg.type === 'ready') {
          void sendFile(false);
        } else if (msg.type === 'requestBytes') {
          void sendFile(true);
        }
      }),
    );

    disposables.push(
      vscode.window.onDidChangeActiveColorTheme(() => {
        void webview.postMessage({ type: 'theme', theme: getThemeKind() });
      }),
    );

    if (document.uri.scheme === 'file') {
      const pattern = new vscode.RelativePattern(
        vscode.Uri.file(path.dirname(document.uri.fsPath)),
        path.basename(document.uri.fsPath),
      );
      const watcher = vscode.workspace.createFileSystemWatcher(pattern);
      watcher.onDidChange(() => void sendFile(false));
      disposables.push(watcher);
    }

    webviewPanel.onDidDispose(() => {
      for (const d of disposables) d.dispose();
    });
  }
}

function activate(context) {
  const provider = new MeshEditorProvider(context);
  context.subscriptions.push(
    vscode.window.registerCustomEditorProvider('meshViewer.editor', provider, {
      webviewOptions: { retainContextWhenHidden: true },
      supportsMultipleEditorsPerDocument: false,
    }),
  );
}

function deactivate() {}

module.exports = { activate, deactivate };
