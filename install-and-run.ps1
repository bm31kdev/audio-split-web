<#
  AudioSplit Studio v1.4.0 - Windows installation and one-command startup.
  Execution: powershell -ExecutionPolicy Bypass -File .\install-and-run.ps1
#>
[CmdletBinding()]
param([switch]$SkipServer, [string]$ProgressFile)

$ErrorActionPreference = 'Stop'
$workspace = $PSScriptRoot
$venvPython = Join-Path $workspace '.venv\Scripts\python.exe'
$requirementsPath = Join-Path $workspace 'requirements.txt'
$requirementsLockPath = Join-Path $workspace 'requirements-windows-py311.lock'
$requirementsStamp = Join-Path $workspace '.venv\.audiosplit-requirements.sha256'
$runtimeStamp = Join-Path $workspace '.venv\.audiosplit-runtime.sha256'
$telemetryPath = if ($ProgressFile) { Join-Path (Split-Path -Parent $ProgressFile) 'first-run-telemetry.json' } else { $null }

function Set-SetupTelemetry([System.Collections.IDictionary]$values) {
    if (-not $telemetryPath) { return }
    try {
        $json = $values | ConvertTo-Json -Compress
        [System.IO.File]::WriteAllText($telemetryPath, $json, [System.Text.UTF8Encoding]::new($false))
    } catch { }
}

function Set-SetupStage([string]$stage) {
    if (-not $ProgressFile) { return }
    [System.IO.File]::WriteAllText($ProgressFile, $stage, [System.Text.UTF8Encoding]::new($false))
}

Set-SetupStage 'checking-runtime'

function Install-WingetPackage([string]$id) {
    Write-Host "Installation de $id..." -ForegroundColor Cyan
    winget install --id $id --exact --accept-package-agreements --accept-source-agreements
    if ($LASTEXITCODE -ne 0) { throw "Winget could not install $id (code $LASTEXITCODE)." }
}

function Find-Python311 {
    $launcher = Get-Command py -ErrorAction SilentlyContinue
    if (-not $launcher) { return $null }
    $found = & $launcher.Source -3.11 -c "import sys; print(sys.executable)" 2>$null
    if ($LASTEXITCODE -eq 0 -and $found) { return $found.Trim() }
    return $null
}

function Get-AudioSplitHardwareProfile {
    $profile = @{
        Processor = $env:PROCESSOR_IDENTIFIER
        LogicalCores = [System.Environment]::ProcessorCount
        MemoryGiB = 0
        DownloadMbps = $null
    }
    try {
        $processor = Get-CimInstance -ClassName Win32_Processor -ErrorAction Stop | Select-Object -First 1
        if ($processor.Name) { $profile.Processor = [string]$processor.Name }
        if ($processor.NumberOfLogicalProcessors) { $profile.LogicalCores = [int]$processor.NumberOfLogicalProcessors }
    } catch { }
    try {
        $computer = Get-CimInstance -ClassName Win32_ComputerSystem -ErrorAction Stop
        if ($computer.TotalPhysicalMemory) { $profile.MemoryGiB = [math]::Round([double]$computer.TotalPhysicalMemory / 1GB, 1) }
    } catch { }
    return $profile
}

function Measure-DependencyDownloadMbps {
    # Measure a small range from the same package host used by pip; upload no data.
    try {
        $torchLine = Get-Content -LiteralPath $requirementsLockPath | Where-Object { $_ -match '^torch==' } | Select-Object -First 1
        if ($torchLine -notmatch '^torch==([^ ]+)') { return $null }
        $torchVersion = $Matches[1]
        $metadata = Invoke-RestMethod -Uri "https://pypi.org/pypi/torch/$torchVersion/json" -TimeoutSec 10
        $wheelName = "torch-$torchVersion-cp311-cp311-win_amd64.whl"
        $wheel = $metadata.urls | Where-Object { $_.filename -eq $wheelName } | Select-Object -First 1
        if (-not $wheel) { return $null }

        [System.Net.ServicePointManager]::SecurityProtocol = [System.Net.ServicePointManager]::SecurityProtocol -bor [System.Net.SecurityProtocolType]::Tls12
        $sampleBytes = 2MB
        $request = [System.Net.HttpWebRequest]::Create([string]$wheel.url)
        $request.Method = 'GET'
        $request.AddRange(0, $sampleBytes - 1)
        $request.Timeout = 10000
        $request.ReadWriteTimeout = 10000
        $response = $request.GetResponse()
        $stream = $response.GetResponseStream()
        $buffer = [byte[]]::new(65536)
        $received = 0
        $watch = [System.Diagnostics.Stopwatch]::StartNew()
        try {
            while ($received -lt $sampleBytes) {
                $count = $stream.Read($buffer, 0, [math]::Min($buffer.Length, $sampleBytes - $received))
                if ($count -le 0) { break }
                $received += $count
            }
        } finally {
            $watch.Stop()
            $stream.Dispose()
            $response.Dispose()
        }
        if ($received -lt 128KB -or $watch.Elapsed.TotalSeconds -le 0.05) { return $null }
        return [math]::Round(($received * 8 / 1MB) / $watch.Elapsed.TotalSeconds, 1)
    } catch {
        return $null
    }
}

function Get-Python311 {
    $found = Find-Python311
    if (-not $found) {
        Install-WingetPackage 'Python.Python.3.11'
        $found = Find-Python311
    }
    if (-not $found) {
        # Winget may install Python before this PowerShell process sees its new PATH.
        $pythonRoots = @(
            (Join-Path $env:LOCALAPPDATA 'Programs\Python'),
            $env:ProgramFiles,
            ${env:ProgramFiles(x86)}
        ) | Where-Object { $_ -and (Test-Path -LiteralPath $_) } | Select-Object -Unique
        foreach ($root in $pythonRoots) {
            $installations = Get-ChildItem -LiteralPath $root -Directory -Filter 'Python311*' -ErrorAction SilentlyContinue
            foreach ($installation in $installations) {
                $candidate = Join-Path $installation.FullName 'python.exe'
                if (Test-Path -LiteralPath $candidate) { $found = $candidate; break }
            }
            if ($found) { break }
        }
    }
    if (-not $found) { throw 'Python 3.11 was not found after installation.' }
    return $found
}

function Enable-FFmpeg {
    $command = Get-Command ffmpeg -ErrorAction SilentlyContinue
    if (-not $command) { Install-WingetPackage 'Gyan.FFmpeg.Shared' }
    $command = Get-Command ffmpeg -ErrorAction SilentlyContinue
    if (-not $command) {
        $packageRoot = Join-Path $env:LOCALAPPDATA 'Microsoft\WinGet\Packages'
        $exe = Get-ChildItem -LiteralPath $packageRoot -Recurse -Filter 'ffmpeg.exe' -ErrorAction SilentlyContinue | Select-Object -First 1
        if ($exe) { $env:Path += ";$($exe.DirectoryName)" }
    }
    $command = Get-Command ffmpeg -ErrorAction SilentlyContinue
    if (-not $command) { throw "FFmpeg is installed but cannot be found. Reopen PowerShell and run this script again." }
    & ffmpeg -version *> $null
    if ($LASTEXITCODE -ne 0) { throw 'FFmpeg did not start correctly.' }
}

Write-Host ''
Write-Host 'AudioSplit Studio - automatic setup' -ForegroundColor Green
if ($ProgressFile) {
    $machineProfile = Get-AudioSplitHardwareProfile
    $machineProfile.DownloadMbps = Measure-DependencyDownloadMbps
    Set-SetupTelemetry $machineProfile
}
$python311 = Get-Python311
Enable-FFmpeg

$createdVenv = $false
if (-not (Test-Path -LiteralPath $venvPython)) {
    Set-SetupStage 'creating-environment'
    Write-Host 'Creating Python environment...' -ForegroundColor Cyan
    & $python311 -m venv (Join-Path $workspace '.venv')
    if ($LASTEXITCODE -ne 0) { throw 'Could not create the Python environment.' }
    $createdVenv = $true
}

$requirementsHash = (Get-FileHash -LiteralPath $requirementsPath -Algorithm SHA256).Hash + (Get-FileHash -LiteralPath $requirementsLockPath -Algorithm SHA256).Hash
$needsDependencyInstall = $createdVenv -or -not (Test-Path -LiteralPath $requirementsStamp)
if (-not $needsDependencyInstall) {
    $installedStamp = Get-Content -LiteralPath $requirementsStamp -Raw -ErrorAction SilentlyContinue
    $installedHash = if ([string]::IsNullOrWhiteSpace($installedStamp)) { '' } else { $installedStamp.Trim() }
    $needsDependencyInstall = $installedHash -ne $requirementsHash
}

function Install-AudioSplitDependencies {
    Set-SetupStage 'installing-dependencies'
    Write-Host 'Installing / verifying dependencies...' -ForegroundColor Cyan
    $env:PIP_DISABLE_PIP_VERSION_CHECK = '1'
    & $venvPython -m pip install --disable-pip-version-check --prefer-binary --require-hashes -r $requirementsLockPath
    if ($LASTEXITCODE -ne 0) { throw 'Python dependency installation failed.' }
    [System.IO.File]::WriteAllText($requirementsStamp, $requirementsHash)
}

if ($needsDependencyInstall) { Install-AudioSplitDependencies }

Write-Host 'Validating installation...' -ForegroundColor Cyan
Set-SetupStage 'validating-installation'
$packageCheck = "import importlib.util, sys; required = ('demucs', 'fastapi', 'multipart', 'soundfile', 'torch', 'torchaudio', 'torchcodec', 'uvicorn'); missing = [name for name in required if importlib.util.find_spec(name) is None]; print('Missing packages: ' + ', '.join(missing)) if missing else None; sys.exit(bool(missing))"
& $venvPython -c $packageCheck
$validationExitCode = $LASTEXITCODE
if ($validationExitCode -ne 0 -and -not $needsDependencyInstall) {
    Write-Host 'The existing environment is incomplete; repairing dependencies...' -ForegroundColor Yellow
    Install-AudioSplitDependencies
    & $venvPython -c $packageCheck
    $validationExitCode = $LASTEXITCODE
}
if ($validationExitCode -ne 0) { throw 'Python dependency validation failed.' }

# Check the expensive Torch/Demucs imports only after the dependency hash exists.
# Empty or damaged stamp files are treated as cache misses instead of null dereferences.
$runtimeAlreadyValidated = $false
if (-not $needsDependencyInstall -and (Test-Path -LiteralPath $runtimeStamp)) {
    $runtimeStampContent = Get-Content -LiteralPath $runtimeStamp -Raw -ErrorAction SilentlyContinue
    if (-not [string]::IsNullOrWhiteSpace($runtimeStampContent)) {
        $runtimeAlreadyValidated = $runtimeStampContent.Trim() -eq $requirementsHash
    }
}
if (-not $runtimeAlreadyValidated -and (Test-Path -LiteralPath $runtimeStamp)) {
    Remove-Item -LiteralPath $runtimeStamp -Force
}
if ($runtimeAlreadyValidated) {
    Write-Host 'Python audio : OK (quick check)' -ForegroundColor Green
} else {
    Set-SetupStage 'validating-audio'
    Write-Host 'First PyTorch startup check: loading the audio engine can take a little while...' -ForegroundColor Yellow
    & $venvPython -c "import demucs, fastapi, multipart, soundfile, torch, torchaudio, torchcodec, uvicorn; print('Python audio : OK')"
    $validationExitCode = $LASTEXITCODE
    if ($validationExitCode -ne 0 -and -not $needsDependencyInstall) {
        Write-Host 'The existing environment failed its first audio check; repairing dependencies...' -ForegroundColor Yellow
        Install-AudioSplitDependencies
        & $venvPython -c "import demucs, fastapi, multipart, soundfile, torch, torchaudio, torchcodec, uvicorn; print('Python audio : OK')"
        $validationExitCode = $LASTEXITCODE
    }
    if ($validationExitCode -ne 0) { throw 'Python audio runtime validation failed.' }
    [System.IO.File]::WriteAllText($runtimeStamp, $requirementsHash)
}

Write-Host ''
Write-Host 'Installation complete: OK' -ForegroundColor Green
if ($SkipServer) { Set-SetupStage 'ready'; Write-Host 'Validation mode: server not started.'; exit 0 }

function Test-AudioSplitServer([int]$port) {
    try {
        $schema = Invoke-RestMethod -Uri "http://127.0.0.1:$port/openapi.json" -TimeoutSec 2
        if ($schema.info.title -ne 'AudioSplit Studio') { return $false }
        if ([version]$schema.info.version -lt [version]'1.7.15' -or
            -not $schema.paths.'/api/diagnostics'.get -or -not $schema.paths.'/api/diagnostics/browser'.post) { return 'outdated' }
        return 'current'
    } catch { return $false }
}

function Test-PortAvailable([int]$port) {
    $listener = [System.Net.Sockets.TcpListener]::new([System.Net.IPAddress]::Loopback, $port)
    try {
        $listener.Start()
        return $true
    } catch {
        return $false
    } finally {
        $listener.Stop()
    }
}

function Find-AudioSplitEndpoint {
    foreach ($port in 8000..8010) {
        $url = "http://127.0.0.1:$port"
        $running = Test-AudioSplitServer $port
        if ($running -eq 'outdated') { throw "AudioSplit Studio on port $port is outdated. Stop it with Ctrl+C in its PowerShell window, then run this launcher again." }
        if ($running -eq 'current') { return @{ Port = $port; Url = $url; Reuse = $true } }
        if (Test-PortAvailable $port) { return @{ Port = $port; Url = $url; Reuse = $false } }
    }
    throw 'Ports 8000–8010 are in use. Close another application and run the launcher again.'
}

function Get-AudioSplitLaunchUrl([string]$url) {
    return "$($url.TrimEnd('/'))/?launch=$([guid]::NewGuid().ToString('N'))"
}

$endpoint = Find-AudioSplitEndpoint
Set-SetupStage "starting-server:$($endpoint.Port)"
$serverPort = $endpoint.Port
if ($endpoint.Reuse) {
    Write-Host 'AudioSplit Studio is already running; opening the existing instance.' -ForegroundColor Yellow
    Start-Process (Get-AudioSplitLaunchUrl $endpoint.Url)
    exit 0
}

Write-Host "Opening AudioSplit Studio at $($endpoint.Url)" -ForegroundColor Green
$browserJob = Start-Job -ArgumentList $endpoint.Url -ScriptBlock {
    param($url)
    for ($attempt = 0; $attempt -lt 60; $attempt++) {
        try {
            $response = Invoke-WebRequest -Uri $url -UseBasicParsing -TimeoutSec 1
            if ($response.StatusCode -eq 200) { Start-Process "$($url.TrimEnd('/'))/?launch=$([guid]::NewGuid().ToString('N'))"; return }
        } catch { }
        Start-Sleep -Milliseconds 500
    }
}
try {
    & $venvPython -m uvicorn app.main:app --host 127.0.0.1 --port $serverPort
} finally {
    Stop-Job $browserJob -ErrorAction SilentlyContinue
    Remove-Job $browserJob -Force -ErrorAction SilentlyContinue
}
