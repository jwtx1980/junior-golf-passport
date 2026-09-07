param(
  [Parameter(Mandatory = $true)]
  [string]$SourcePath,
  [Parameter(Mandatory = $true)]
  [string]$OutputPath,
  [ValidateRange(128, 4096)]
  [int]$MaxDimension = 1200,
  [ValidateRange(1, 100)]
  [int]$Quality = 80
)

$ErrorActionPreference = "Stop"
Add-Type -AssemblyName System.Drawing

$source = (Resolve-Path -LiteralPath $SourcePath).Path
$workspace = [System.IO.Path]::GetFullPath((Get-Location).Path)
$output = [System.IO.Path]::GetFullPath((Join-Path (Get-Location) $OutputPath))
if (-not $output.StartsWith($workspace, [System.StringComparison]::OrdinalIgnoreCase)) {
  throw "Output must stay inside the project workspace."
}

$outputDirectory = Split-Path -Parent $output
if (-not (Test-Path -LiteralPath $outputDirectory)) {
  New-Item -ItemType Directory -Path $outputDirectory | Out-Null
}

$image = [System.Drawing.Image]::FromFile($source)
try {
  # Apply camera orientation before calculating the resized dimensions.
  if ($image.PropertyIdList -contains 274) {
    $orientation = $image.GetPropertyItem(274).Value[0]
    $rotation = @{
      2 = [System.Drawing.RotateFlipType]::RotateNoneFlipX
      3 = [System.Drawing.RotateFlipType]::Rotate180FlipNone
      4 = [System.Drawing.RotateFlipType]::Rotate180FlipX
      5 = [System.Drawing.RotateFlipType]::Rotate90FlipX
      6 = [System.Drawing.RotateFlipType]::Rotate90FlipNone
      7 = [System.Drawing.RotateFlipType]::Rotate270FlipX
      8 = [System.Drawing.RotateFlipType]::Rotate270FlipNone
    }[$orientation]
    if ($null -ne $rotation) { $image.RotateFlip($rotation) }
  }

  $scale = [Math]::Min(1.0, $MaxDimension / [double][Math]::Max($image.Width, $image.Height))
  $width = [Math]::Max(1, [int][Math]::Round($image.Width * $scale))
  $height = [Math]::Max(1, [int][Math]::Round($image.Height * $scale))
  $bitmap = [System.Drawing.Bitmap]::new(
    $width,
    $height,
    [System.Drawing.Imaging.PixelFormat]::Format24bppRgb
  )
  try {
    $graphics = [System.Drawing.Graphics]::FromImage($bitmap)
    try {
      $graphics.Clear([System.Drawing.Color]::White)
      $graphics.CompositingQuality = [System.Drawing.Drawing2D.CompositingQuality]::HighQuality
      $graphics.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
      $graphics.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality
      $graphics.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
      $graphics.DrawImage($image, 0, 0, $width, $height)
    } finally {
      $graphics.Dispose()
    }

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
      $bitmap.Save($output, $codec, $parameters)
    } finally {
      $parameters.Dispose()
    }
  } finally {
    $bitmap.Dispose()
  }
} finally {
  $image.Dispose()
}

$result = Get-Item -LiteralPath $output
[pscustomobject]@{
  Path = $result.FullName
  Bytes = $result.Length
  Width = $width
  Height = $height
} | ConvertTo-Json -Compress
