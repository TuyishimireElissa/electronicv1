[CmdletBinding()]
param()

$ErrorActionPreference = 'Stop'

# This script is intentionally Windows-only. CI runs it on windows-latest;
# local non-Windows development must not report a Windows certification.
if ([System.Environment]::OSVersion.Platform -ne [System.PlatformID]::Win32NT) {
    Write-Warning 'Windows launcher execution requires Windows; skipping probe execution.'
    exit 0
}

$repoRoot = Split-Path -Parent $PSScriptRoot
$packageJson = Get-Content -LiteralPath (Join-Path $repoRoot 'package.json') -Raw | ConvertFrom-Json
$version = [string]$packageJson.version
$folderName = "Electronics-Master-Lab-$version-windows"
$releaseRoot = Join-Path (Join-Path $repoRoot 'release') $folderName
$zipPath = "${releaseRoot}.zip"
$requiredFiles = @('index.html', 'START-WINDOWS.cmd', 'START-WINDOWS.ps1', 'README.txt', 'version.json')

function Assert-LeafFile {
    param([string]$Path)
    if (-not (Test-Path -LiteralPath $Path -PathType Leaf)) {
        throw "Required release file is missing: $Path"
    }
}

function Assert-LauncherText {
    param([string]$Path, [string]$NormalLaunchCommand)
    Assert-LeafFile $Path
    $text = [System.IO.File]::ReadAllText($Path)
    if (-not $text.Contains('index.html')) { throw "Launcher does not reference index.html: $Path" }
    if (-not $text.Contains($NormalLaunchCommand)) { throw "Launcher lost its normal browser launch command: $Path" }
    if ($text -notmatch 'EML_LAUNCHER_PROBE') { throw "Launcher diagnostic probe is missing: $Path" }
    # The echo text says "No Node.js"; only reject actual runtime command names.
    if ($text -match '(?i)(node\.exe|node\s+|npm(?:\.cmd)?\s+|npx(?:\.cmd)?\s+|vite\s+)') {
        throw "Launcher appears to require a development runtime: $Path"
    }
}

Assert-LeafFile $zipPath
$tempRoot = Join-Path ([System.IO.Path]::GetTempPath()) ("eml-launcher-" + [guid]::NewGuid().ToString('N'))
$extractRoot = Join-Path $tempRoot 'extracted'
$originalPath = $env:Path
$originalProbe = $env:EML_LAUNCHER_PROBE
$originalLog = $env:EML_LAUNCH_LOG

try {
    New-Item -ItemType Directory -Path $tempRoot -Force | Out-Null
    New-Item -ItemType Directory -Path $extractRoot -Force | Out-Null
    Expand-Archive -LiteralPath $zipPath -DestinationPath $extractRoot -Force
    $packageDir = Join-Path $extractRoot $folderName
    foreach ($file in $requiredFiles) { Assert-LeafFile (Join-Path $packageDir $file) }

    $versionInfo = Get-Content -LiteralPath (Join-Path $packageDir 'version.json') -Raw | ConvertFrom-Json
    if ([string]$versionInfo.version -ne $version) { throw 'version.json does not match package.json.' }
    if ($versionInfo.requiresNodeAtRuntime -ne $false) { throw 'version.json must declare requiresNodeAtRuntime=false.' }
    Assert-LauncherText (Join-Path $packageDir 'START-WINDOWS.cmd') 'start ""'
    Assert-LauncherText (Join-Path $packageDir 'START-WINDOWS.ps1') 'Start-Process'

    # Keep the probe PATH limited to Windows system directories. setup-node's
    # hosted-toolcache location is therefore unavailable to launcher children.
    $env:Path = "$env:SystemRoot\System32;$env:SystemRoot"
    $nodeLookup = & where.exe node 2>$null
    if ($LASTEXITCODE -eq 0) { throw "Node.js is unexpectedly visible on the launcher probe PATH: $nodeLookup" }

    $cmdProbe = Join-Path $tempRoot 'browser-probe.cmd'
    $psProbe = Join-Path $tempRoot 'browser-probe.ps1'
    [System.IO.File]::WriteAllText($cmdProbe, "@echo off`r`n> `"%EML_LAUNCH_LOG%`" echo %~1`r`n")
    [System.IO.File]::WriteAllText($psProbe, "param([string]`$Target)`r`n[System.IO.File]::WriteAllText(`$env:EML_LAUNCH_LOG, `$Target)`r`n")

    function Assert-ProbeTarget {
        param([string]$Log, [string]$Expected)
        Assert-LeafFile $Log
        $actual = [System.IO.File]::ReadAllText($Log).Trim()
        $actualFull = [System.IO.Path]::GetFullPath($actual)
        $expectedFull = [System.IO.Path]::GetFullPath($Expected)
        if ($actualFull -ine $expectedFull) { throw "Launcher opened '$actualFull' instead of '$expectedFull'." }
        Write-Host "Launcher probe opened the packaged game: $actualFull"
    }

    # CMD: call the real generated launcher; its diagnostic branch calls the
    # probe synchronously and records the exact HTML path it received.
    $cmdLog = Join-Path $tempRoot 'cmd-target.txt'
    $env:EML_LAUNCHER_PROBE = $cmdProbe
    $env:EML_LAUNCH_LOG = $cmdLog
    $cmdCommand = 'call "' + (Join-Path $packageDir 'START-WINDOWS.cmd') + '"'
    & cmd.exe /d /c $cmdCommand
    if ($LASTEXITCODE -ne 0) { throw "START-WINDOWS.cmd failed with exit code $LASTEXITCODE." }
    Assert-ProbeTarget $cmdLog (Join-Path $packageDir 'index.html')

    # PowerShell: invoke the real generated .ps1 in this clean probe session.
    # Its diagnostic branch calls the .ps1 probe with the same HTML path.
    $psLog = Join-Path $tempRoot 'powershell-target.txt'
    $env:EML_LAUNCHER_PROBE = $psProbe
    $env:EML_LAUNCH_LOG = $psLog
    & (Join-Path $packageDir 'START-WINDOWS.ps1')
    Assert-ProbeTarget $psLog (Join-Path $packageDir 'index.html')

    Write-Host 'Windows launcher probes passed with a system-only PATH. Run the Playwright offline spec for browser startup/save coverage.'
}
finally {
    $env:Path = $originalPath
    $env:EML_LAUNCHER_PROBE = $originalProbe
    $env:EML_LAUNCH_LOG = $originalLog
    if (Test-Path -LiteralPath $tempRoot) { Remove-Item -LiteralPath $tempRoot -Recurse -Force -ErrorAction SilentlyContinue }
}
