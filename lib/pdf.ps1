# Draws pages of a PDF with the reader built in to Windows. Prints the page sizes; writes <n>.jpg for the pages asked for.
param([string]$File, [string]$Out, [int]$From = 0, [int]$Count = 4, [int]$Tall = 2000)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$null = [Windows.Storage.StorageFile, Windows.Storage, ContentType = WindowsRuntime]
$null = [Windows.Data.Pdf.PdfDocument, Windows.Data.Pdf, ContentType = WindowsRuntime]
$null = [Windows.Graphics.Imaging.BitmapEncoder, Windows.Graphics, ContentType = WindowsRuntime]
$null = [Windows.Storage.Streams.InMemoryRandomAccessStream, Windows.Storage.Streams, ContentType = WindowsRuntime]
$ext = [System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 }
$op = ($ext | Where-Object { $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1' })[0]
$act = ($ext | Where-Object { $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncAction' })[0]
function Wait-Op($o, $t) { $k = $op.MakeGenericMethod($t).Invoke($null, @($o)); $k.Wait(); $k.Result }
function Wait-Act($o) { $act.Invoke($null, @($o)).Wait() }
$f = Wait-Op ([Windows.Storage.StorageFile]::GetFileFromPathAsync($File)) ([Windows.Storage.StorageFile])
$d = Wait-Op ([Windows.Data.Pdf.PdfDocument]::LoadFromFileAsync($f)) ([Windows.Data.Pdf.PdfDocument])
$size = @()
for ($i = 0; $i -lt $d.PageCount; $i++) {
  $p = $d.GetPage($i); $k = $Tall / $p.Size.Height; $w = [uint32][math]::Round($p.Size.Width * $k)
  $size += "[$w,$Tall]"
  if ($i -ge $From -and $i -lt $From + $Count) {
    $o = New-Object Windows.Data.Pdf.PdfPageRenderOptions; $o.DestinationWidth = $w; $o.DestinationHeight = [uint32]$Tall; $o.BitmapEncoderId = [Windows.Graphics.Imaging.BitmapEncoder]::JpegEncoderId
    $s = New-Object Windows.Storage.Streams.InMemoryRandomAccessStream
    Wait-Act ($p.RenderToStreamAsync($s, $o)); $s.Seek(0)
    $n = [System.IO.WindowsRuntimeStreamExtensions]::AsStreamForRead($s); $t = [System.IO.File]::Create((Join-Path $Out "$i.tmp")); $n.CopyTo($t); $t.Close(); $n.Dispose()
    Move-Item -LiteralPath (Join-Path $Out "$i.tmp") -Destination (Join-Path $Out "$i.jpg") -Force
  }
  $p.Dispose()
}
'{"pages":[' + ($size -join ',') + ']}'
