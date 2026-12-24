$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
$source = [System.Drawing.Image]::FromFile("$PWD\assets\zerosky.png")
try {
  $icons = @{ StoreLogo = 50; Square44x44Logo = 44; Square150x150Logo = 150 }
  foreach ($name in $icons.Keys) {
    $size = $icons[$name]
    $image = [System.Drawing.Bitmap]::new($size, $size)
    $graphics = [System.Drawing.Graphics]::FromImage($image)
    try {
      $graphics.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
      $graphics.DrawImage($source, 0, 0, $size, $size)
      $image.Save("$env:MSIX_ASSETS\$name.png", [System.Drawing.Imaging.ImageFormat]::Png)
    } finally {
      $graphics.Dispose()
      $image.Dispose()
    }
  }
} finally {
  $source.Dispose()
}
