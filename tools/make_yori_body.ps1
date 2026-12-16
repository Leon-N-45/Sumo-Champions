# make_yori_body.ps1
#   【今は使わない】今の *_yori.png は、手を描き直した新しい絵から design/suriashi/3_tsukami.js で作った物。これを動かすと前の手に戻る
#   assets/img/body/yori.png（寄りの体の元絵）から、取組で使う体の絵を作る。
#     body/p1_yori.png・body/p2_yori.png … 元絵を縮めて、他の体の絵（478×489）と同じ縦の大きさ・足の高さにそろえたもの
#     body/cpu_yori.png                 … 同じ形で、CPU の体と同じ灰色（肌はグレー、まわしは濃いグレー）
#     body/*_yori_front.png・*_yori_back.png … 寄りの絵を、相手と重なる線（CutX）で前と奥に分けたもの。
#         片方だけの寄りの時、奥（向こうの腕・前の足）を相手の後ろに、前を相手の手前に重ねる（js/ui/ui.js）
#   横は腕が長いので 478 より広い（WIDTH）。力士の真ん中（CENTER_X）が絵の真ん中に来るようにする。
#   yori.png を描き直したら、これをもう一度動かす：
#     powershell -ExecutionPolicy Bypass -File tools\make_yori_body.ps1
param(
    [double]$Scale = 0.42,     # 元絵を何倍に縮めるか（立った体と同じくらいの大きさに）
    [int]$CenterX = 560,       # 元絵の中の、力士の真ん中（両足の間）の横の位置
    [int]$Width = 590,         # 作る絵の横幅（縦は 489）
    [int]$CutX = 950           # 元絵の中で、ここより右（相手の側）を「奥」にする
)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
$dir = Join-Path $PSScriptRoot '..\assets\img\body'
$src = [System.Drawing.Bitmap]::FromFile((Resolve-Path (Join-Path $dir 'yori.png')))
$FrameH = 489
$imgW = [int][Math]::Round($src.Width * $Scale); $imgH = [int][Math]::Round($src.Height * $Scale)
$dx = [int][Math]::Round($Width / 2 - $CenterX * $Scale)
$dy = $FrameH - 1 - $imgH            # 足の裏を一番下にそろえる（他の体の絵と同じ）
$cut = [int][Math]::Round($dx + $CutX * $Scale)   # 作った絵の中の、前と奥の境目

$out = New-Object System.Drawing.Bitmap $Width, $FrameH, ([System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
$g = [System.Drawing.Graphics]::FromImage($out)
$g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
$g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
$g.Clear([System.Drawing.Color]::Transparent)
$g.DrawImage($src, $dx, $dy, $imgW, $imgH)
$g.Dispose(); $src.Dispose()

Add-Type -ReferencedAssemblies System.Drawing -TypeDefinition @"
using System; using System.Drawing; using System.Drawing.Imaging; using System.Runtime.InteropServices;
public static class YoriImg {
  // CPU：まわし（js/room/dressing.js の isMawPx と同じ見分け方）は濃いグレー、それ以外は明るさの灰色
  public static void Gray(Bitmap b) {
    var d = b.LockBits(new Rectangle(0, 0, b.Width, b.Height), ImageLockMode.ReadWrite, PixelFormat.Format32bppArgb);
    int n = d.Stride * b.Height; var px = new byte[n]; Marshal.Copy(d.Scan0, px, 0, n);
    for (int i = 0; i < n; i += 4) {
      if (px[i + 3] == 0) continue;
      int B = px[i], G = px[i + 1], R = px[i + 2];
      bool maw = B > G + 35 && R > G + 12 && B >= R;
      int v = maw ? (int)Math.Round(R * 0.5) : (int)Math.Round((0.299 * R + 0.587 * G + 0.114 * B) * 0.9);
      v = Math.Max(0, Math.Min(255, v));
      px[i] = px[i + 1] = px[i + 2] = (byte)v;
    }
    Marshal.Copy(px, 0, d.Scan0, n); b.UnlockBits(d);
  }
  // x が cut より左だけ（front=true）／右だけ（front=false）を残した写しを作る
  public static Bitmap Part(Bitmap b, int cut, bool front) {
    var o = (Bitmap)b.Clone();
    var d = o.LockBits(new Rectangle(0, 0, o.Width, o.Height), ImageLockMode.ReadWrite, PixelFormat.Format32bppArgb);
    int n = d.Stride * o.Height; var px = new byte[n]; Marshal.Copy(d.Scan0, px, 0, n);
    for (int y = 0; y < o.Height; y++) for (int x = 0; x < o.Width; x++) {
      bool isFront = x < cut;
      if (isFront != front) px[y * d.Stride + x * 4 + 3] = 0;
    }
    Marshal.Copy(px, 0, d.Scan0, n); o.UnlockBits(d);
    return o;
  }
}
"@
$png = [System.Drawing.Imaging.ImageFormat]::Png
function Save-Set($bmp, $prefix) {
    $bmp.Save((Join-Path $dir "${prefix}_yori.png"), $png)
    $f = [YoriImg]::Part($bmp, $cut, $true);  $f.Save((Join-Path $dir "${prefix}_yori_front.png"), $png); $f.Dispose()
    $k = [YoriImg]::Part($bmp, $cut, $false); $k.Save((Join-Path $dir "${prefix}_yori_back.png"), $png); $k.Dispose()
}
Save-Set $out 'p1'
Save-Set $out 'p2'
[YoriImg]::Gray($out)
Save-Set $out 'cpu'
$out.Dispose()
Write-Host "made p1/p2/cpu _yori, _yori_front, _yori_back  ($Width x $FrameH, scale $Scale, cut $cut)"
