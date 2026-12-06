# Starts an Android emulator and moves its window onto the primary screen.
# The emulator sometimes opens its window above the top of the screen
# (negative Y) on this machine, so it looks like nothing appeared.
#
# Usage:  .\tools\start-emulator.ps1            (defaults to Pixel_9_Pro)
#         .\tools\start-emulator.ps1 Flexiflo_Tab_8in
param([string]$Avd = 'Pixel_9_Pro')

Add-Type -AssemblyName System.Windows.Forms
Add-Type @"
using System; using System.Runtime.InteropServices;
public class EmuWin {
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int L, T, R, B; }
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] public static extern bool MoveWindow(IntPtr h, int x, int y, int w, int ht, bool repaint);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int cmd);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
}
"@

function Get-EmulatorWindow {
    Get-Process qemu-system-x86_64 -ErrorAction SilentlyContinue |
        Where-Object { $_.MainWindowHandle -ne 0 -and $_.MainWindowTitle -like "*$Avd*" } |
        Select-Object -First 1
}

if (-not (Get-EmulatorWindow)) {
    Write-Host "Starting emulator $Avd..."
    flutter emulators --launch $Avd | Out-Null
}

$proc = $null
for ($i = 0; $i -lt 60 -and -not $proc; $i++) {
    Start-Sleep -Seconds 1
    $proc = Get-EmulatorWindow
}
if (-not $proc) { Write-Warning "Emulator window for $Avd did not appear within 60s."; exit 1 }

# Give the emulator a moment to finish positioning itself, then correct it.
Start-Sleep -Seconds 3
$h = $proc.MainWindowHandle
$r = New-Object EmuWin+RECT
[EmuWin]::GetWindowRect($h, [ref]$r) | Out-Null
$w = $r.R - $r.L; $ht = $r.B - $r.T
$area = [System.Windows.Forms.Screen]::PrimaryScreen.WorkingArea

if ($r.L -lt $area.Left -or $r.T -lt $area.Top -or $r.R -gt $area.Right -or $r.B -gt $area.Bottom) {
    $x = [Math]::Max($area.Left, $area.Right - $w - 20)
    $y = $area.Top
    [EmuWin]::MoveWindow($h, $x, $y, $w, $ht, $true) | Out-Null
    Write-Host "Moved emulator window from ($($r.L),$($r.T)) to ($x,$y)."
}
[EmuWin]::ShowWindow($h, 9) | Out-Null   # SW_RESTORE
[EmuWin]::SetForegroundWindow($h) | Out-Null
Write-Host "Emulator $Avd is on screen."
