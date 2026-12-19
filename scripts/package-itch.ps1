$ErrorActionPreference = "Stop"

Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem

$root = Split-Path -Parent $PSScriptRoot
$distPath = Join-Path $root "dist"
$indexPath = Join-Path $distPath "index.html"
$archivePath = Join-Path $root "touch-grass-itch-compatible.zip"

if (-not (Test-Path -LiteralPath $indexPath -PathType Leaf)) {
  throw "Production build not found at $indexPath. Run npm run build first."
}

if (Test-Path -LiteralPath $archivePath) {
  Remove-Item -LiteralPath $archivePath
}

$archive = [System.IO.Compression.ZipFile]::Open(
  $archivePath,
  [System.IO.Compression.ZipArchiveMode]::Create
)

try {
  $files = Get-ChildItem -LiteralPath $distPath -File -Recurse
  foreach ($file in $files) {
    $relativePath = $file.FullName.Substring($distPath.Length + 1).Replace("\", "/")
    $entry = $archive.CreateEntry($relativePath, [System.IO.Compression.CompressionLevel]::Optimal)
    $sourceStream = [System.IO.File]::OpenRead($file.FullName)
    try {
      $entryStream = $entry.Open()
      try {
        $sourceStream.CopyTo($entryStream)
      } finally {
        $entryStream.Dispose()
      }
    } finally {
      $sourceStream.Dispose()
    }
  }
} finally {
  $archive.Dispose()
}

Write-Output "Created $archivePath"
