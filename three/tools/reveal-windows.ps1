param([Parameter(Mandatory=$true)][string]$FilePath)

$ErrorActionPreference = 'Stop'
# Let the shell select the file in an existing folder window when possible.
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class StudioShell {
    [DllImport("shell32.dll", CharSet=CharSet.Unicode, PreserveSig=false)]
    public static extern void SHParseDisplayName(string path, IntPtr ctx, out IntPtr pidl, uint mask, IntPtr attrs);

    [DllImport("shell32.dll", PreserveSig=false)]
    public static extern void SHOpenFolderAndSelectItems(IntPtr pidl, uint count, IntPtr children, uint flags);

    [DllImport("user32.dll")]
    public static extern bool ShowWindowAsync(IntPtr hwnd, int command);

    [DllImport("user32.dll")]
    public static extern bool IsWindowVisible(IntPtr hwnd);

    [DllImport("user32.dll")]
    public static extern bool IsIconic(IntPtr hwnd);

    [DllImport("user32.dll")]
    public static extern bool SetForegroundWindow(IntPtr hwnd);
}
'@

$item = [IntPtr]::Zero
[StudioShell]::SHParseDisplayName($FilePath, [IntPtr]::Zero, [ref]$item, 0, [IntPtr]::Zero)
try {
    [StudioShell]::SHOpenFolderAndSelectItems($item, 0, [IntPtr]::Zero, 0)
} finally {
    [Runtime.InteropServices.Marshal]::FreeCoTaskMem($item)
}

# Explorer can inherit the helper's hidden startup state. Restore only the
# folder that actually selected our file, even if it was already minimized.
$folder = Split-Path -LiteralPath $FilePath
$shell = New-Object -ComObject Shell.Application
for ($attempt = 0; $attempt -lt 25; $attempt++) {
    foreach ($window in $shell.Windows()) {
        if ($window.Document.Folder.Self.Path -ne $folder) { continue }
        $selection = $window.Document.SelectedItems()
        if ($selection.Count -ne 1 -or $selection.Item(0).Path -ne $FilePath) { continue }
        $handle = [IntPtr]$window.HWND
        if (![StudioShell]::IsWindowVisible($handle) -or [StudioShell]::IsIconic($handle)) {
            [void][StudioShell]::ShowWindowAsync($handle, 9) # SW_RESTORE
            continue
        }
        [void][StudioShell]::SetForegroundWindow($handle)
        return
    }
    Start-Sleep -Milliseconds 80
}
throw 'Explorer did not display the selected file.'
