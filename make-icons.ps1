Add-Type -AssemblyName System.Drawing

function New-RoundedPath([single]$x, [single]$y, [single]$w, [single]$h, [single]$r) {
  $p = New-Object System.Drawing.Drawing2D.GraphicsPath
  $d = $r * 2
  $p.AddArc($x, $y, $d, $d, 180, 90)
  $p.AddArc($x + $w - $d, $y, $d, $d, 270, 90)
  $p.AddArc($x + $w - $d, $y + $h - $d, $d, $d, 0, 90)
  $p.AddArc($x, $y + $h - $d, $d, $d, 90, 90)
  $p.CloseFigure()
  return $p
}

function Draw-Icon([int]$size, [string]$outPath, [bool]$maskable) {
  $bmp = New-Object System.Drawing.Bitmap($size, $size, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
  $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
  $g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality

  $s = $size / 512.0
  $g.ScaleTransform($s, $s)

  $rect = New-Object System.Drawing.Rectangle(0, 0, 512, 512)
  $c1 = [System.Drawing.Color]::FromArgb(20, 184, 166)
  $c2 = [System.Drawing.Color]::FromArgb(15, 118, 110)
  $bg = New-Object System.Drawing.Drawing2D.LinearGradientBrush($rect, $c1, $c2, [single]45)

  if ($maskable) {
    $g.FillRectangle($bg, $rect)
    $g.TranslateTransform(256, 256)
    $g.ScaleTransform(0.78, 0.78)
    $g.TranslateTransform(-256, -256)
  } else {
    $bgPath = New-RoundedPath 0 0 512 512 112
    $g.FillPath($bg, $bgPath)
    $bgPath.Dispose()
  }

  $shadow = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(40, 0, 0, 0))
  $shadowPath = New-RoundedPath 116 176 288 216 24
  $g.FillPath($shadow, $shadowPath)
  $shadowPath.Dispose()

  $pageBrush = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::White)
  $book = New-RoundedPath 112 168 288 216 24
  $g.FillPath($pageBrush, $book)
  $book.Dispose()

  $spineBrush = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(60, 15, 118, 110))
  $spine = New-RoundedPath 250 186 12 180 6
  $g.FillPath($spineBrush, $spine)
  $spine.Dispose()

  $linePen = New-Object System.Drawing.Pen([System.Drawing.Color]::FromArgb(45, 15, 118, 110), 8)
  $g.DrawLine($linePen, 146, 232, 220, 232)
  $g.DrawLine($linePen, 146, 276, 214, 276)
  $g.DrawLine($linePen, 146, 320, 200, 320)
  $g.DrawLine($linePen, 292, 232, 366, 232)
  $g.DrawLine($linePen, 292, 276, 360, 276)
  $linePen.Dispose()

  $white = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::White)
  $amber = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(245, 158, 11))
  $g.FillEllipse($white, 310, 298, 156, 156)
  $g.FillEllipse($amber, 326, 314, 124, 124)

  $handPen = New-Object System.Drawing.Pen([System.Drawing.Color]::White, 14)
  $handPen.StartCap = [System.Drawing.Drawing2D.LineCap]::Round
  $handPen.EndCap = [System.Drawing.Drawing2D.LineCap]::Round
  $g.DrawLine($handPen, 388, 338, 388, 380)
  $g.DrawLine($handPen, 388, 380, 416, 396)
  $handPen.Dispose()

  $bmp.Save($outPath, [System.Drawing.Imaging.ImageFormat]::Png)

  $white.Dispose()
  $amber.Dispose()
  $pageBrush.Dispose()
  $spineBrush.Dispose()
  $shadow.Dispose()
  $bg.Dispose()
  $g.Dispose()
  $bmp.Dispose()
}

$root = "C:\Users\Saraye Tel\Documents\Default Project\school-app\docs\icons"
Draw-Icon 192 (Join-Path $root "icon-192.png") $false
Draw-Icon 512 (Join-Path $root "icon-512.png") $false
Draw-Icon 512 (Join-Path $root "icon-maskable-512.png") $true
Get-ChildItem $root | Select-Object Name, Length
