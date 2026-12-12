# Optional Windows asset-authoring helper. PNGs are checked in; deployments do not run this.
Add-Type -AssemblyName System.Drawing
$iconDirectory = Join-Path $PSScriptRoot '../public/pwa'
[System.IO.Directory]::CreateDirectory($iconDirectory) | Out-Null
$canvas = [System.Drawing.Bitmap]::new(1024, 1024)
$graphics = [System.Drawing.Graphics]::FromImage($canvas)
$graphics.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
$graphics.ScaleTransform(2, 2)
$graphics.Clear([System.Drawing.ColorTranslator]::FromHtml('#047857'))
$outline = [System.Drawing.Pen]::new([System.Drawing.Color]::White, 14)
$outline.StartCap = $outline.EndCap = [System.Drawing.Drawing2D.LineCap]::Round
$path = [System.Drawing.Drawing2D.GraphicsPath]::new()
$path.AddArc(164, 96, 56, 56, 180, 90)
$path.AddArc(292, 96, 56, 56, 270, 90)
$path.AddArc(292, 360, 56, 56, 0, 90)
$path.AddArc(164, 360, 56, 56, 90, 90)
$path.CloseFigure()
$graphics.DrawPath($outline, $path)
$graphics.DrawLine($outline, 232, 123, 280, 123)
$graphics.DrawLine($outline, 244, 388, 268, 388)
$check = [System.Drawing.Pen]::new([System.Drawing.ColorTranslator]::FromHtml('#6ee7b7'), 20)
$check.StartCap = $check.EndCap = [System.Drawing.Drawing2D.LineCap]::Round
$check.LineJoin = [System.Drawing.Drawing2D.LineJoin]::Round
$points = [System.Drawing.PointF[]]@([System.Drawing.PointF]::new(204, 254), [System.Drawing.PointF]::new(244, 294), [System.Drawing.PointF]::new(310, 216))
$graphics.DrawLines($check, $points)
foreach ($asset in @(@{Name='icon-192.png'; Size=192}, @{Name='icon-512.png'; Size=512}, @{Name='icon-maskable-512.png'; Size=512}, @{Name='apple-touch-icon.png'; Size=180})) {
  $bitmap = [System.Drawing.Bitmap]::new($asset.Size, $asset.Size)
  $resizer = [System.Drawing.Graphics]::FromImage($bitmap)
  $resizer.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
  $resizer.DrawImage($canvas, 0, 0, $asset.Size, $asset.Size)
  $bitmap.Save((Join-Path $iconDirectory $asset.Name), [System.Drawing.Imaging.ImageFormat]::Png)
  $resizer.Dispose()
  $bitmap.Dispose()
}
$check.Dispose()
$outline.Dispose()
$path.Dispose()
$graphics.Dispose()
$canvas.Dispose()
