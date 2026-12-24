$ErrorActionPreference = 'Stop'
$NootRoot = Split-Path -Parent $PSScriptRoot
$NootArguments = @($args)
Set-Location -LiteralPath $NootRoot

if (-not (Get-Command link.exe -ErrorAction SilentlyContinue)) {
    $NootVswhere = Join-Path ${env:ProgramFiles(x86)} 'Microsoft Visual Studio\Installer\vswhere.exe'
    if (-not (Test-Path -LiteralPath $NootVswhere)) { throw 'Install Visual Studio C++ Build Tools and the Windows SDK first.' }
    $NootVsPath = & $NootVswhere -latest -products '*' -requires Microsoft.VisualStudio.Component.VC.Tools.x86.x64 -property installationPath
    if (-not $NootVsPath) { throw 'Visual Studio Desktop development with C++ is required.' }
    $NootDevShell = Join-Path $NootVsPath 'Common7\Tools\Launch-VsDevShell.ps1'
    & $NootDevShell -Arch amd64 -HostArch amd64 -SkipAutomaticLocation
}

if ($NootArguments[0] -eq '--cargo') {
    & cargo @($NootArguments | Select-Object -Skip 1)
} else {
    & node (Join-Path $NootRoot 'node_modules\@tauri-apps\cli\tauri.js') @NootArguments
}
exit $LASTEXITCODE
