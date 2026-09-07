param(
  [string]$SourcePath = "assets/junior-golf-hero.png",
  [string]$OutputPath = "assets/junior-golf-hero.jpg",
  [ValidateRange(1, 100)]
  [int]$Quality = 84
)

$ErrorActionPreference = "Stop"
Add-Type -AssemblyName System.Drawing

$source = (Resolve-Path -LiteralPath $SourcePath).Path
$output = [System.IO.Path]::GetFullPath((Join-Path (Get-Location) $OutputPath))
$workspace = [System.IO.Path]::GetFullPath((Get-Location).Path)
if (-not $output.StartsWith($workspace, [System.StringComparison]::OrdinalIgnoreCase)) {
  throw "Output must stay inside the project workspace."
}

$image = [System.Drawing.Image]::FromFile($source)
try {
  $codec = [System.Drawing.Imaging.ImageCodecInfo]::GetImageEncoders() |
    Where-Object { $_.MimeType -eq "image/jpeg" } |
    Select-Object -First 1
  if (-not $codec) { throw "JPEG encoder is unavailable." }

  $parameters = [System.Drawing.Imaging.EncoderParameters]::new(1)
  $parameters.Param[0] = [System.Drawing.Imaging.EncoderParameter]::new(
    [System.Drawing.Imaging.Encoder]::Quality,
    [long]$Quality
  )
  try {
    $image.Save($output, $codec, $parameters)
  } finally {
    $parameters.Dispose()
  }
} finally {
  $image.Dispose()
}

$result = Get-Item -LiteralPath $output
Write-Output "$($result.FullName) ($($result.Length) bytes)"
