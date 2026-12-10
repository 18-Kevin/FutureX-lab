# Generates the PNG brand and extension icons from the same geometry as
# backend/public/brand/logo-mark.svg. Requires Windows PowerShell 5+ (System.Drawing).
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing

$Root = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)
$BrandDir = Join-Path $Root 'backend/public/brand'
$ExtensionDir = Join-Path $Root 'extension/icons'
$DesktopDir = Join-Path $Root 'desktop/assets'
New-Item -ItemType Directory -Force -Path $BrandDir, $ExtensionDir | Out-Null

function New-FutureXIcon {
  param(
    [int]$Size,
    [string]$Path
  )

  $scale = 8
  $canvas = $Size * $scale
  $bitmap = New-Object System.Drawing.Bitmap($canvas, $canvas)
  $graphics = [System.Drawing.Graphics]::FromImage($bitmap)
  $graphics.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
  $graphics.CompositingQuality = [System.Drawing.Drawing2D.CompositingQuality]::HighQuality
  $graphics.Clear([System.Drawing.Color]::Transparent)

  $s = $canvas / 48.0

  # Rounded tile with a one-unit transparent inset.
  $diameter = 22 * $s
  $inner = $s
  $corner = 25 * $s
  $shape = New-Object System.Drawing.Drawing2D.GraphicsPath
  $shape.AddArc($inner, $inner, $diameter, $diameter, 180, 90)
  $shape.AddArc($corner, $inner, $diameter, $diameter, 270, 90)
  $shape.AddArc($corner, $corner, $diameter, $diameter, 0, 90)
  $shape.AddArc($inner, $corner, $diameter, $diameter, 90, 90)
  $shape.CloseFigure()
  $ink = New-Object System.Drawing.SolidBrush([System.Drawing.ColorTranslator]::FromHtml('#132347'))
  $graphics.FillPath($ink, $shape)

  $blue = New-Object System.Drawing.Pen([System.Drawing.ColorTranslator]::FromHtml('#8eaaff'), (3.5 * $s))
  $white = New-Object System.Drawing.Pen([System.Drawing.ColorTranslator]::FromHtml('#f0f4ff'), (3.5 * $s))
  foreach ($pen in $blue, $white) {
    $pen.StartCap = [System.Drawing.Drawing2D.LineCap]::Square
    $pen.EndCap = [System.Drawing.Drawing2D.LineCap]::Square
  }
  $stem = @(
    (New-Object System.Drawing.PointF((10 * $s), (35 * $s))),
    (New-Object System.Drawing.PointF((10 * $s), (13 * $s))),
    (New-Object System.Drawing.PointF((23 * $s), (13 * $s)))
  )
  $graphics.DrawLines($white, $stem)
  $graphics.DrawLine($white, (10 * $s), (23 * $s), (19 * $s), (23 * $s))
  $graphics.DrawLine($white, (25 * $s), (14 * $s), (38 * $s), (35 * $s))
  $graphics.DrawLine($blue, (25 * $s), (35 * $s), (38 * $s), (14 * $s))

  $ember = New-Object System.Drawing.SolidBrush([System.Drawing.ColorTranslator]::FromHtml('#ffad77'))
  $dot = 2.6 * $s
  $graphics.FillEllipse($ember, (31.5 * $s) - $dot, (24.5 * $s) - $dot, $dot * 2, $dot * 2)

  $graphics.Dispose()

  # Downscale for crisp anti-aliasing.
  $final = New-Object System.Drawing.Bitmap($Size, $Size)
  $finalGraphics = [System.Drawing.Graphics]::FromImage($final)
  $finalGraphics.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
  $finalGraphics.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
  $finalGraphics.DrawImage($bitmap, 0, 0, $Size, $Size)
  $finalGraphics.Dispose()
  $bitmap.Dispose()

  $final.Save($Path, [System.Drawing.Imaging.ImageFormat]::Png)
  $final.Dispose()

  $blue.Dispose()
  $white.Dispose()
  $ink.Dispose()
  $ember.Dispose()
  $shape.Dispose()
}

New-FutureXIcon -Size 32 -Path (Join-Path $BrandDir 'favicon-32.png')
New-FutureXIcon -Size 180 -Path (Join-Path $BrandDir 'apple-touch-icon.png')
New-FutureXIcon -Size 512 -Path (Join-Path $BrandDir 'icon-512.png')
foreach ($size in 16, 32, 48, 128) {
  New-FutureXIcon -Size $size -Path (Join-Path $ExtensionDir "icon-$size.png")
}

New-FutureXIcon -Size 512 -Path (Join-Path $DesktopDir 'icon.png')
New-FutureXIcon -Size 32 -Path (Join-Path $DesktopDir 'tray.png')

Write-Output 'Generated brand, extension and desktop icons.'
