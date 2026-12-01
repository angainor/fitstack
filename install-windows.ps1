param(
    [string]$InstallDir = (Join-Path $env:LOCALAPPDATA 'Programs\GPXstack'),
    [switch]$NoDesktopShortcut
)

$ErrorActionPreference = 'Stop'
$AppName = 'GPXstack'
$sourceRoot = $PSScriptRoot

function Test-Python3 {
    $candidates = @(
        @{ Name = 'py'; Arguments = @('-3') },
        @{ Name = 'python'; Arguments = @() },
        @{ Name = 'python3'; Arguments = @() }
    )

    foreach ($candidate in $candidates) {
        $command = Get-Command $candidate.Name -ErrorAction SilentlyContinue
        if (-not $command) { continue }

        $arguments = @($candidate.Arguments) + @(
            '-c',
            'import sys; print("%d.%d" % sys.version_info[:2])'
        )
        try {
            $version = & $command.Source @arguments 2>$null
        } catch {
            continue
        }
        if ($LASTEXITCODE -eq 0 -and [version]$version -ge [version]'3.8') {
            return $true
        }
    }
    return $false
}

if (-not (Test-Python3)) {
    Write-Host ''
    Write-Host "$AppName server needs Python 3.8 or newer." -ForegroundColor Yellow
    Write-Host 'Install it from https://www.python.org/downloads/windows/'
    Write-Host 'Enable "Add python.exe to PATH", then run this installer again.'
    exit 1
}

if (-not (Test-Path (Join-Path $sourceRoot 'tools\serve.py'))) {
    throw 'tools\serve.py was not found next to this installer.'
}

$installDir = [IO.Path]::GetFullPath($InstallDir)
$sourceFull = [IO.Path]::GetFullPath($sourceRoot).TrimEnd('\')
$targetFull = $installDir.TrimEnd('\')
if ($sourceFull -ieq $targetFull) {
    throw 'Choose an install folder different from the source folder.'
}

New-Item -ItemType Directory -Force -Path $installDir | Out-Null

$items = @(
    'athlete.html',
    'css',
    'index.html',
    'js',
    'LICENSE',
    'overlay.html',
    'package.json',
    'README.html',
    'README.md',
    'run-windows.cmd',
    'sync',
    'tools',
    'WINDOWS.md',
    'workouts.html'
)

foreach ($item in $items) {
    $source = Join-Path $sourceRoot $item
    if (-not (Test-Path $source)) {
        throw "Installer source is missing: $item"
    }

    $destination = Join-Path $installDir $item
    if (Test-Path $source -PathType Container) {
        New-Item -ItemType Directory -Force -Path $destination | Out-Null
        Copy-Item -Path (Join-Path $source '*') -Destination $destination -Recurse -Force
    } else {
        Copy-Item -Path $source -Destination $destination -Force
    }
}

foreach ($relative in @(
    'data',
    'data\activities',
    'data\activity-cache',
    'comparisons',
    'workouts',
    'profile'
)) {
    New-Item -ItemType Directory -Force -Path (Join-Path $installDir $relative) | Out-Null
}

function New-GPXstackShortcut([string]$ShortcutPath) {
    $shell = New-Object -ComObject WScript.Shell
    $shortcut = $shell.CreateShortcut($ShortcutPath)
    $shortcut.TargetPath = Join-Path $installDir 'run-windows.cmd'
    $shortcut.WorkingDirectory = $installDir
    $shortcut.Description = 'Start the GPXstack local server'
    $shortcut.Save()
}

$startMenu = Join-Path $env:APPDATA 'Microsoft\Windows\Start Menu\Programs'
New-Item -ItemType Directory -Force -Path $startMenu | Out-Null
New-GPXstackShortcut (Join-Path $startMenu 'GPXstack Server.lnk')

if (-not $NoDesktopShortcut) {
    $desktop = [Environment]::GetFolderPath('Desktop')
    if ($desktop) {
        New-GPXstackShortcut (Join-Path $desktop 'GPXstack Server.lnk')
    }
}

Write-Host ''
Write-Host "Installed $AppName Server to $installDir" -ForegroundColor Green
Write-Host 'Start it from the Start Menu or Desktop shortcut "GPXstack Server".'
Write-Host 'The server opens http://127.0.0.1:8000/ in your browser.'
