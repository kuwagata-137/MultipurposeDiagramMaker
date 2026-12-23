# 試験を、画面に表示しない別のデスクトップで実行する（Windows 専用。hidden-desktop.js から呼ぶ）。
#   Windows の入力先（フォーカス）はデスクトップごとに分かれている。別のデスクトップで起動したブラウザは、
#   使用中の画面の入力先を奪えず、窓も表示されない。子プロセスは同じデスクトップを引き継ぐ。
#   優先度は「通常以下」にし、同時に実行するのは 2 つまでにして、使用中のアプリの動作を遅くしない。
#   使い方: hidden-desktop.ps1 -Exe <実行ファイル> -Line <引数の文字列> [-Windows <窓の記録を書くファイル>]
param([Parameter(Mandatory)][string]$Exe, [string]$Line = $env:MDM_HIDDEN_LINE, [string]$Windows = '')
$ErrorActionPreference = 'Stop'
Add-Type -TypeDefinition @'
using System;
using System.Collections.Generic;
using System.ComponentModel;
using System.Runtime.InteropServices;
using System.Text;
public static class HiddenDesktop {
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)] struct STARTUPINFO { public int cb; public string r1, lpDesktop, lpTitle; public int x, y, w, h, cx, cy, fill, flags; public short show, r2; public IntPtr r3, hIn, hOut, hErr; }
  [StructLayout(LayoutKind.Sequential)] struct PROCESS_INFORMATION { public IntPtr hProcess, hThread; public int pid, tid; }
  [StructLayout(LayoutKind.Sequential)] struct RECT { public int l, t, r, b; }
  delegate bool EnumProc(IntPtr h, IntPtr p);
  [DllImport("user32.dll", CharSet = CharSet.Unicode, SetLastError = true)] static extern IntPtr CreateDesktop(string name, IntPtr dev, IntPtr mode, int flags, uint access, IntPtr sa);
  [DllImport("user32.dll")] static extern bool CloseDesktop(IntPtr h);
  [DllImport("user32.dll")] static extern bool EnumDesktopWindows(IntPtr d, EnumProc f, IntPtr p);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out int pid);
  [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr h, out RECT r);
  [DllImport("kernel32.dll")] static extern IntPtr GetStdHandle(int n);
  [DllImport("kernel32.dll")] static extern bool SetHandleInformation(IntPtr h, int mask, int flags);
  [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)] static extern bool CreateProcess(string app, StringBuilder cmd, IntPtr pa, IntPtr ta, bool inherit, uint flags, IntPtr env, string dir, ref STARTUPINFO si, out PROCESS_INFORMATION pi);
  [DllImport("kernel32.dll")] static extern uint WaitForSingleObject(IntPtr h, uint ms);
  [DllImport("kernel32.dll")] static extern bool GetExitCodeProcess(IntPtr h, out int code);
  [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr h);
  const uint CREATE_NO_WINDOW = 0x08000000, BELOW_NORMAL = 0x4000, GENERIC_ALL = 0x10000000;
  public static int Run(string exe, string line, string dir, List<string> seen) {
    string name = "mdm-test-" + System.Diagnostics.Process.GetCurrentProcess().Id;
    IntPtr desk = CreateDesktop(name, IntPtr.Zero, IntPtr.Zero, 0, GENERIC_ALL, IntPtr.Zero); if (desk == IntPtr.Zero) throw new Win32Exception();
    try {
      var si = new STARTUPINFO(); si.cb = Marshal.SizeOf(typeof(STARTUPINFO)); si.lpDesktop = "winsta0\\" + name; si.flags = 0x100;
      si.hIn = GetStdHandle(-10); si.hOut = GetStdHandle(-11); si.hErr = GetStdHandle(-12); foreach (var h in new[] { si.hIn, si.hOut, si.hErr }) SetHandleInformation(h, 1, 1);
      PROCESS_INFORMATION pi; var cmd = new StringBuilder("\"" + exe + "\" " + line);
      if (!CreateProcess(exe, cmd, IntPtr.Zero, IntPtr.Zero, true, CREATE_NO_WINDOW | BELOW_NORMAL, IntPtr.Zero, dir, ref si, out pi)) throw new Win32Exception();
      CloseHandle(pi.hThread); while (WaitForSingleObject(pi.hProcess, seen == null ? 0xFFFFFFFF : 100) != 0) Look(desk, seen);
      int code; GetExitCodeProcess(pi.hProcess, out code); CloseHandle(pi.hProcess); return code;
    } finally { CloseDesktop(desk); }
  }
  static void Look(IntPtr desk, List<string> seen) {
    EnumDesktopWindows(desk, (h, p) => { int pid; GetWindowThreadProcessId(h, out pid); var c = new StringBuilder(80); GetClassName(h, c, 80); RECT r; GetWindowRect(h, out r); string who = "?"; try { who = System.Diagnostics.Process.GetProcessById(pid).ProcessName; } catch { }
      string s = (IsWindowVisible(h) ? "表示" : "非表示") + "\t" + who + "\t" + c + "\t" + (r.r - r.l) + "x" + (r.b - r.t); if (!seen.Contains(s)) seen.Add(s); return true; }, IntPtr.Zero);
  }
}
'@
$seen = $null; if ($Windows) { $seen = [System.Collections.Generic.List[string]]::new() }
$slot = $null; $told = $false
while (-not $slot) {   # 空きを待つ。途中で止まった試験の分は、Windows が自動で空ける
  foreach ($i in 1, 2) {
    $m = New-Object System.Threading.Mutex($false, "mdm-test-slot-$i"); $got = $false
    try { $got = $m.WaitOne(0) } catch [System.Threading.AbandonedMutexException] { $got = $true }
    if ($got) { $slot = $m; break }
    $m.Dispose()
  }
  if ($slot) { break }
  if (-not $told) { $told = $true; Write-Host '  ほかの試験が 2 つ実行中です。終わるまで待ちます' }
  Start-Sleep -Milliseconds 500
}
try { $code = [HiddenDesktop]::Run($Exe, $Line, (Get-Location).Path, $seen) } finally { $slot.ReleaseMutex() }
if ($Windows) { [System.IO.File]::WriteAllLines($Windows, $seen) }
exit $code
