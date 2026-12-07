$ErrorActionPreference = "Stop"
$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path

Write-Host "=== Installing Antigravity 3D Mesh Viewer ===" -ForegroundColor Cyan

# 1. Install Antigravity MCP App Plugin
$PluginDir = Join-Path $env:USERPROFILE ".gemini\config\plugins\mesh-viewer"
$PluginZip = Get-ChildItem -Path (Join-Path $ScriptDir "release") -Filter "mesh-viewer-plugin-*.zip" | Sort-Object LastWriteTime -Descending | Select-Object -First 1

if ($PluginZip) {
  Write-Host "[1/2] Installing Antigravity Plugin to $PluginDir ..."
  if (Test-Path $PluginDir) { Remove-Item -Recurse -Force $PluginDir }
  New-Item -ItemType Directory -Force -Path $PluginDir | Out-Null
  Expand-Archive -Path $PluginZip.FullName -DestinationPath $PluginDir -Force
  Write-Host "      Plugin installed!" -ForegroundColor Green
} else {
  Write-Warning "Plugin zip not found in release/. Skipping plugin install."
}

# 2. Install Antigravity IDE Custom Editor (.vsix)
$Vsix = Get-ChildItem -Path (Join-Path $ScriptDir "release") -Filter "*.vsix" | Sort-Object LastWriteTime -Descending | Select-Object -First 1
$IdeCandidates = @(
  (Join-Path $env:LOCALAPPDATA "Programs\Antigravity IDE\bin\antigravity-ide.cmd"),
  (Get-Command "antigravity-ide" -ErrorAction SilentlyContinue | Select-Object -ExpandProperty Source)
) | Where-Object { $_ -and (Test-Path $_) }

if ($Vsix -and $IdeCandidates.Count -gt 0) {
  $IdeCli = $IdeCandidates[0]
  Write-Host "[2/2] Installing Antigravity IDE extension ($($Vsix.Name))..."
  & $IdeCli --install-extension $Vsix.FullName --force
  Write-Host "      IDE extension installed! Restart Antigravity IDE to activate." -ForegroundColor Green
} else {
  Write-Warning "Antigravity IDE CLI or .vsix not found. You can install the .vsix manually via Extensions -> Install from VSIX."
}

Write-Host "Done!" -ForegroundColor Cyan
