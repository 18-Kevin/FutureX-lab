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

  # Rounded dark tile.
  $radius = 13 * $s
  $rect = New-Object System.Drawing.RectangleF(0, 0, $canvas, $canvas)
  $diameter = $radius * 2
  $shape = New-Object System.Drawing.Drawing2D.GraphicsPath
  $shape.AddArc(0, 0, $diameter, $diameter, 180, 90)
  $shape.AddArc($canvas - $diameter, 0, $diameter, $diameter, 270, 90)
  $shape.AddArc($canvas - $diameter, $canvas - $diameter, $diameter, $diameter, 0, 90)
  $shape.AddArc(0, $canvas - $diameter, $diameter, $diameter, 90, 90)
  $shape.CloseFigure()
  $ink = New-Object System.Drawing.SolidBrush([System.Drawing.ColorTranslator]::FromHtml('#251840'))
  $graphics.FillPath($ink, $shape)

  # X strokes with round caps.
  $lime = New-Object System.Drawing.Pen([System.Drawing.ColorTranslator]::FromHtml('#bc9aff'), (4.6 * $s))
  $lime.StartCap = [System.Drawing.Drawing2D.LineCap]::Round
  $lime.EndCap = [System.Drawing.Drawing2D.LineCap]::Round
  $lime.LineJoin = [System.Drawing.Drawing2D.LineJoin]::Round
  $bone = New-Object System.Drawing.Pen([System.Drawing.ColorTranslator]::FromHtml('#f4ebff'), (4.6 * $s))
  $bone.StartCap = [System.Drawing.Drawing2D.LineCap]::Round
  $bone.EndCap = [System.Drawing.Drawing2D.LineCap]::Round
  $bone.LineJoin = [System.Drawing.Drawing2D.LineJoin]::Round

  $top = @(
    (New-Object System.Drawing.PointF((14 * $s), (14.5 * $s))),
    (New-Object System.Drawing.PointF((24 * $s), (24 * $s))),
    (New-Object System.Drawing.PointF((34 * $s), (14.5 * $s)))
  )
  $bottom = @(
    (New-Object System.Drawing.PointF((14 * $s), (33.5 * $s))),
    (New-Object System.Drawing.PointF((24 * $s), (24 * $s))),
    (New-Object System.Drawing.PointF((34 * $s), (33.5 * $s)))
  )
  $graphics.DrawLines($lime, $top)
  $graphics.DrawLines($bone, $bottom)

  # Ember centre.
  $ember = New-Object System.Drawing.SolidBrush([System.Drawing.ColorTranslator]::FromHtml('#f9a168'))
  $dot = 3.1 * $s
  $graphics.FillEllipse($ember, (24 * $s) - $dot, (24 * $s) - $dot, $dot * 2, $dot * 2)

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

  $lime.Dispose()
  $bone.Dispose()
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
