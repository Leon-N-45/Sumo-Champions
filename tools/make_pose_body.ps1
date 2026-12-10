# make_pose_body.ps1
#   ポーズの体の元絵（assets/img/body/ の inashi2.png・harite.png・buchikamashi.png。大きさがそれぞれ違う）から、
#   取組で使う体の絵を作る：body/p1_<名前>.png・p2_<名前>.png・cpu_<名前>.png
#   ふつうの体（body/p1.png 478×489）と同じ大きさにそろえる。まわしの真ん中を絵の真ん中に、足の裏を一番下に置く。
#     いなし（inashi2）：首の付け根から足の裏までの高さ（＝背の高さ）が同じになるように縮める。
#       腕を上げているので縦に高い（478×640）。上に伸びた分は js/ui/ui.js が箱の上にはみ出して出す（POSE_FRAME_H）
#     張り手（harite）・ぶちかまし（buchikamashi）：腰を落とした・傾いた形なので背の高さでは合わせられない。
#       同じ大きさで描かれた元絵なので、決めた倍率（Scale）で縮める。張り手は腕を伸ばしているので横に広い（POSE_FRAME_W）
#   どれも右向き（相手が右）の絵。左を向く時は js/ui/ui.js が左右を返す。
#   CPU は寄りの体と同じ灰色（まわしは濃いグレー、それ以外は明るさの灰色）。
#   元絵を描き直したら、これをもう一度動かす：
#     powershell -ExecutionPolicy Bypass -File tools\make_pose_body.ps1
param(
    [int]$RefNeck = 5,         # body/p1.png の首の付け根（真ん中の列のいちばん上。絵の中の y）
    [int]$RefFeet = 488        # body/p1.png の足の裏（絵の中の y）
)
# 名前・絵の横・縦・倍率（0 なら背の高さで合わせる）
$poses = @(
    @{ Name = "inashi2";      W = 478; H = 640; Scale = 0 },
    @{ Name = "harite";       W = 540; H = 489; Scale = 0.236 },
    @{ Name = "buchikamashi"; W = 478; H = 489; Scale = 0.236 }
)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
Add-Type -ReferencedAssemblies System.Drawing -TypeDefinition @"
using System; using System.Drawing; using System.Drawing.Imaging; using System.Runtime.InteropServices;
public static class InashiImg {
  static byte[] Read(Bitmap b, out int stride) {
    var d = b.LockBits(new Rectangle(0, 0, b.Width, b.Height), ImageLockMode.ReadOnly, PixelFormat.Format32bppArgb);
    stride = d.Stride; int n = d.Stride * b.Height; var px = new byte[n]; Marshal.Copy(d.Scan0, px, 0, n); b.UnlockBits(d); return px;
  }
  static bool Maw(byte[] px, int i) { int B = px[i], G = px[i + 1], R = px[i + 2]; return B > G + 35 && R > G + 12 && B >= R; }
  // まわし（js/room/dressing.js の isMawPx と同じ見分け方）の左右の端・上の端と、足の裏（いちばん下の色のある行）
  public static int[] Measure(Bitmap b) {
    int s; var px = Read(b, out s);
    int x0 = int.MaxValue, x1 = -1, y0 = int.MaxValue, feet = -1;
    for (int y = 0; y < b.Height; y++) for (int x = 0; x < b.Width; x++) {
      int i = y * s + x * 4; if (px[i + 3] < 128) continue;
      if (y > feet) feet = y;
      if (Maw(px, i)) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; }
    }
    return new int[] { x0, x1, y0, feet };
  }
  // 首の付け根：真ん中の列で、いちばん上の色のある画素（顔を付ける高さを決めるのに使う）
  public static int NeckTop(Bitmap b, int cx) {
    int s; var px = Read(b, out s);
    for (int y = 0; y < b.Height; y++) { int i = y * s + cx * 4; if (px[i + 3] >= 128) return y; }
    return -1;
  }
  public static void Gray(Bitmap b) {
    var d = b.LockBits(new Rectangle(0, 0, b.Width, b.Height), ImageLockMode.ReadWrite, PixelFormat.Format32bppArgb);
    int n = d.Stride * b.Height; var px = new byte[n]; Marshal.Copy(d.Scan0, px, 0, n);
    for (int i = 0; i < n; i += 4) {
      if (px[i + 3] == 0) continue;
      int v = Maw(px, i) ? (int)Math.Round(px[i + 2] * 0.5) : (int)Math.Round((0.299 * px[i + 2] + 0.587 * px[i + 1] + 0.114 * px[i]) * 0.9);
      v = Math.Max(0, Math.Min(255, v)); px[i] = px[i + 1] = px[i + 2] = (byte)v;
    }
    Marshal.Copy(px, 0, d.Scan0, n); b.UnlockBits(d);
  }
}
"@
$dir = Join-Path $PSScriptRoot '..\assets\img\body'
foreach ($pz in $poses) {
    $name = $pz.Name; $FrameW = $pz.W; $FrameH = $pz.H; $RefCenterX = ($FrameW - 1) / 2.0
    $src = [System.Drawing.Bitmap]::FromFile((Resolve-Path (Join-Path $dir "$name.png")))
    $m = [InashiImg]::Measure($src)                       # x0, x1, mawTop, feet
    $cx = ($m[0] + $m[1]) / 2.0
    $srcNeck = [InashiImg]::NeckTop($src, [int][Math]::Round($cx))
    $scale = if ($pz.Scale -gt 0) { $pz.Scale } else { ($RefFeet - $RefNeck) / [double]($m[3] - $srcNeck) }
    $imgW = [int][Math]::Round($src.Width * $scale); $imgH = [int][Math]::Round($src.Height * $scale)
    $dx = [int][Math]::Round($RefCenterX - $cx * $scale)
    $dy = [int][Math]::Round(($FrameH - 1) - $m[3] * $scale)   # 足の裏を一番下の行に
    if ($dy -lt 0) { throw "$name : 絵が FrameH($FrameH) に入りません（上に $(-$dy) 足りない）" }
    if ($dx -lt 0 -or $dx + $imgW -gt $FrameW) { Write-Warning "$name : 横がはみ出します（dx $dx, 幅 $imgW, FrameW $FrameW）" }
    $out = New-Object System.Drawing.Bitmap $FrameW, $FrameH, ([System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
    $g = [System.Drawing.Graphics]::FromImage($out)
    $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
    $g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
    $g.Clear([System.Drawing.Color]::Transparent)
    $g.DrawImage($src, $dx, $dy, $imgW, $imgH)
    $g.Dispose(); $src.Dispose()
    $neck = [InashiImg]::NeckTop($out, [int]$RefCenterX)
    foreach ($side in 'p1', 'p2') { $out.Save((Join-Path $dir "${side}_$name.png"), [System.Drawing.Imaging.ImageFormat]::Png) }
    [InashiImg]::Gray($out)
    $out.Save((Join-Path $dir "cpu_$name.png"), [System.Drawing.Imaging.ImageFormat]::Png)
    $out.Dispose()
    # 首の付け根の、ふつうの体（489 の絵）に直した高さ：POSE_HEAD_DROP の目安（ふつうの体は 1 前後）
    "{0}: scale {1:N3}  size {2}x{3}  offset ({4},{5})  neck y {6} -> as 489-frame {7}" -f $name, $scale, $imgW, $imgH, $dx, $dy, $neck, ($neck - ($FrameH - 489))
}
