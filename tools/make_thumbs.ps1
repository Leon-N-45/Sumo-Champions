# tools/make_thumbs.ps1
#
# スモチャン管理部屋（kanri/）の一覧に出す、小さい絵（サムネ）を作る。
#   元の絵（力士の顔は 480x600 ほど・1枚数百KB）を一覧では 40 ほどの大きさでしか出さないので、
#   長い辺を 128 にした絵を assets/img/thumbs/<フォルダ>/ に作り、管理部屋はそちらを読む（20MB ほど → 1MB ほど）。
#   作った絵の一覧を assets/img/thumbs/list.js に書く（無い絵は管理部屋が元の絵を読む）。
#
#   実行:  powershell -ExecutionPolicy Bypass -File tools/make_thumbs.ps1
#   tools/stamp_version.js が公開の前に呼ぶ。元の絵より新しいサムネがあれば作り直さない。
#   git に入っている絵だけを使う（作業中の絵・試しの絵は作らない）。

$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root

$SIZE = 128
$dirs = @('faces', 'goods', 'card', 'albums')
$files = git ls-files ($dirs | ForEach-Object { "assets/img/$_" }) | Where-Object { $_ -match '\.(png|jpg|jpeg)$' }

# 直している途中（コミットしていない変更がある）の絵からは作らない（公開していない絵がサムネに出ないように）
$dirty = @(git diff --name-only HEAD -- ($dirs | ForEach-Object { "assets/img/$_" }))

$made = 0; $list = @()
foreach ($rel in $files) {
    $src = Join-Path $root $rel
    if (-not (Test-Path $src)) { continue }
    $sub = $rel.Substring('assets/img/'.Length)                 # faces/xxx.png
    $out = Join-Path $root ('assets/img/thumbs/' + ($sub -replace '\.(jpg|jpeg)$', '.png'))
    $list += ($sub -replace '\.(jpg|jpeg)$', '.png')
    if (Test-Path $out) {
        if ($dirty -contains $rel) { continue }
        if ((Get-Item $out).LastWriteTime -ge (Get-Item $src).LastWriteTime) { continue }
    }
    New-Item -ItemType Directory -Force (Split-Path $out) | Out-Null
    $img = [System.Drawing.Image]::FromFile($src)
    try {
        $k = [Math]::Min(1.0, $SIZE / [Math]::Max($img.Width, $img.Height))
        $w = [Math]::Max(1, [int][Math]::Round($img.Width * $k)); $h = [Math]::Max(1, [int][Math]::Round($img.Height * $k))
        $bmp = New-Object System.Drawing.Bitmap $w, $h, ([System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
        $g = [System.Drawing.Graphics]::FromImage($bmp)
        $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
        $g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
        $g.CompositingQuality = [System.Drawing.Drawing2D.CompositingQuality]::HighQuality
        $attr = New-Object System.Drawing.Imaging.ImageAttributes
        $attr.SetWrapMode([System.Drawing.Drawing2D.WrapMode]::TileFlipXY)   # 縁がにじまないように
        $g.DrawImage($img, (New-Object System.Drawing.Rectangle 0, 0, $w, $h), 0, 0, $img.Width, $img.Height, [System.Drawing.GraphicsUnit]::Pixel, $attr)
        $g.Dispose()
        $bmp.Save($out, [System.Drawing.Imaging.ImageFormat]::Png)
        $bmp.Dispose()
        $made++
    } finally { $img.Dispose() }
}

# 作った絵の一覧（管理部屋が、サムネがある絵だけサムネを使うため）
$js = "// tools/make_thumbs.ps1 が作る。手で直さないこと`n" +
      "window.KANRI_THUMBS = new Set(" + (ConvertTo-Json -Compress @($list | Sort-Object)) + ");`n"
[System.IO.File]::WriteAllText((Join-Path $root 'assets/img/thumbs/list.js'), $js, (New-Object System.Text.UTF8Encoding $false))
Write-Output "サムネ：$($list.Count) 枚（新しく作ったのは $made 枚）"
