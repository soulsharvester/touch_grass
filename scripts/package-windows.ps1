$ErrorActionPreference = "Stop"

$root = Split-Path -Parent $PSScriptRoot

Push-Location $root
try {
  & npm run build
  if ($LASTEXITCODE -ne 0) {
    throw "Project build failed."
  }

  & npx electron-builder --win portable --x64
  if ($LASTEXITCODE -ne 0) {
    throw "Windows executable packaging failed."
  }
} finally {
  Pop-Location
}
