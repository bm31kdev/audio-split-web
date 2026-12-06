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
$script:machineProfile = $null
$script:setupEstimate = $null
$script:lastTelemetryStage = ''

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
    if (-not $script:setupEstimate) { return }
    $durations = $script:setupEstimate
    $remaining = switch -Regex ($stage) {
        '^checking-runtime$' { $durations.Total; break }
        '^creating-environment$' { $durations.Environment + $durations.Dependencies + $durations.Validation + $durations.Audio + $durations.Server; break }
        '^installing-dependencies$' { $durations.Dependencies + $durations.Validation + $durations.Audio + $durations.Server; break }
        '^validating-installation$' { $durations.Validation + $durations.Audio + $durations.Server; break }
        '^validating-audio$' { $durations.Audio + $durations.Server; break }
        '^starting-server:' { $durations.Server; break }
        '^ready$' { 0; break }
        default { $durations.Total }
    }
    $snapshot = @{}
    foreach ($entry in $script:machineProfile.GetEnumerator()) { $snapshot[$entry.Key] = $entry.Value }
    $snapshot.Phase = $stage
    $snapshot.RemainingSeconds = [math]::Max(0, [int][math]::Ceiling($remaining))
    $snapshot.UpdatedUtc = [DateTime]::UtcNow.ToString('o')
    Set-SetupTelemetry $snapshot
}

Set-SetupStage 'checking-runtime'

function Install-WingetPackage([string]$id) {
    Write-Host "Installation de $id..." -ForegroundColor Cyan
    winget install --id $id --exact --accept-package-agreements --accept-source-agreements
    if ($LASTEXITCODE -ne 0) { throw "Winget could not install $id (code $LASTEXITCODE)." }
}

function Find-Python311 {
    # Reuse the project's existing virtual environment when the Windows
    # launcher (py.exe) is unavailable. This is the normal case after an
    # installer-based setup and avoids a false "No installed Python found".
    if (Test-Path -LiteralPath $venvPython) {
        try {
            $venvVersion = & $venvPython -c "import sys; print(f'{sys.version_info.major}.{sys.version_info.minor}')" 2>$null
            if ($LASTEXITCODE -eq 0 -and $venvVersion.Trim() -eq '3.11') {
                return (Resolve-Path -LiteralPath $venvPython).Path
            }
        } catch { }
    }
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
        $lastByte = $sampleBytes - 1
        $request.AddRange(0, $lastByte)
        $request.Timeout = 6000
        $request.ReadWriteTimeout = 3000
        $response = $request.GetResponse()
        $stream = $response.GetResponseStream()
        $buffer = [byte[]]::new(65536)
        $received = 0
        $watch = [System.Diagnostics.Stopwatch]::StartNew()
        try {
            while ($received -lt $sampleBytes) {
                if ($watch.Elapsed.TotalSeconds -ge 8) { break }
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

function Get-AudioSplitInstallEstimate($profile, [bool]$pythonMissing, [bool]$ffmpegMissing, [bool]$environmentMissing, [bool]$dependenciesNeeded, [bool]$runtimeValidationNeeded) {
    $cores = [math]::Max(1, [int]$profile.LogicalCores)
    $memoryGiB = [double]$profile.MemoryGiB
    $cpuFactor = if ($cores -le 2) { 1.65 } elseif ($cores -le 4) { 1.25 } elseif ($cores -ge 12) { 0.82 } else { 1.0 }
    $memoryFactor = if ($memoryGiB -gt 0 -and $memoryGiB -lt 8) { 1.3 } elseif ($memoryGiB -ge 24) { 0.9 } else { 1.0 }

    $downloadMiB = 0
    if ($dependenciesNeeded) { $downloadMiB += 210 }
    if ($pythonMissing) { $downloadMiB += 30 }
    if ($ffmpegMissing) { $downloadMiB += 65 }
    $speed = if ($profile.DownloadMbps -and [double]$profile.DownloadMbps -gt 0) { [double]$profile.DownloadMbps } else { 5.0 }
    $downloadSeconds = ($downloadMiB * 8.4) / [math]::Max(0.5, $speed)

    $pythonSeconds = if ($pythonMissing) { 75 } else { 0 }
    $ffmpegSeconds = if ($ffmpegMissing) { 65 } else { 0 }
    $environmentSeconds = if ($environmentMissing) { 16 } else { 0 }
    $dependencyCpuSeconds = if ($dependenciesNeeded) { 72 * $cpuFactor * $memoryFactor } else { 0 }
    $validationSeconds = if ($dependenciesNeeded) { 12 } else { 4 }
    $audioSeconds = if ($runtimeValidationNeeded) { 34 * $memoryFactor } else { 0 }
    $serverSeconds = if ($SkipServer) { 0 } else { 8 }
    $dependencySeconds = $downloadSeconds + $dependencyCpuSeconds
    $total = $pythonSeconds + $ffmpegSeconds + $environmentSeconds + $dependencySeconds + $validationSeconds + $audioSeconds + $serverSeconds

    return @{
        Python = [math]::Ceiling($pythonSeconds)
        FFmpeg = [math]::Ceiling($ffmpegSeconds)
        Environment = [math]::Ceiling($environmentSeconds)
        Dependencies = [math]::Ceiling($dependencySeconds)
        Validation = [math]::Ceiling($validationSeconds)
        Audio = [math]::Ceiling($audioSeconds)
        Server = [math]::Ceiling($serverSeconds)
        Total = [math]::Max(5, [math]::Ceiling($total))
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
$requirementsHash = (Get-FileHash -LiteralPath $requirementsPath -Algorithm SHA256).Hash + (Get-FileHash -LiteralPath $requirementsLockPath -Algorithm SHA256).Hash
$pythonMissing = -not [bool](Find-Python311)
$ffmpegPresent = [bool](Get-Command ffmpeg -ErrorAction SilentlyContinue)
if (-not $ffmpegPresent) {
    $ffmpegPresent = [bool](Get-Item (Join-Path $env:LOCALAPPDATA 'Microsoft\WinGet\Packages\Gyan.FFmpeg.*\*\bin\ffmpeg.exe') -ErrorAction SilentlyContinue)
}
$ffmpegMissing = -not $ffmpegPresent
$environmentMissing = -not (Test-Path -LiteralPath $venvPython)
$needsDependencyInstall = $environmentMissing -or -not (Test-Path -LiteralPath $requirementsStamp)
if (-not $needsDependencyInstall) {
    $installedStamp = Get-Content -LiteralPath $requirementsStamp -Raw -ErrorAction SilentlyContinue
    $installedHash = if ([string]::IsNullOrWhiteSpace($installedStamp)) { '' } else { $installedStamp.Trim() }
    $needsDependencyInstall = $installedHash -ne $requirementsHash
}
$runtimeValidationNeeded = $needsDependencyInstall -or -not (Test-Path -LiteralPath $runtimeStamp)
if (-not $runtimeValidationNeeded) {
    $runtimeStampContent = Get-Content -LiteralPath $runtimeStamp -Raw -ErrorAction SilentlyContinue
    $runtimeValidationNeeded = [string]::IsNullOrWhiteSpace($runtimeStampContent) -or $runtimeStampContent.Trim() -ne $requirementsHash
}
$needsNetworkSpeedSample = $pythonMissing -or $ffmpegMissing -or $needsDependencyInstall
if ($ProgressFile) {
    $script:machineProfile = Get-AudioSplitHardwareProfile
    if ($needsNetworkSpeedSample) { $script:machineProfile.DownloadMbps = Measure-DependencyDownloadMbps }
    $script:machineProfile.SetupNeeded = $pythonMissing -or $ffmpegMissing -or $needsDependencyInstall -or $runtimeValidationNeeded
    $script:machineProfile.SpeedSampled = $needsNetworkSpeedSample
    $script:setupEstimate = Get-AudioSplitInstallEstimate $script:machineProfile $pythonMissing $ffmpegMissing $environmentMissing $needsDependencyInstall $runtimeValidationNeeded
    Set-SetupStage 'checking-runtime'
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

$needsDependencyInstall = $createdVenv -or $needsDependencyInstall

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

function Stop-AudioSplitInstances {
    # A shortcut launch is a restart action: stop only AudioSplit uvicorn
    # processes, never unrelated Python or PowerShell processes.
    try {
        $processes = Get-CimInstance Win32_Process -ErrorAction SilentlyContinue |
            Where-Object {
                $_.Name -in @('python.exe', 'pythonw.exe', 'uvicorn.exe') -and
                [string]$_.CommandLine -match 'uvicorn\s+app\.main:app'
            }
        foreach ($process in $processes) {
            Stop-Process -Id ([int]$process.ProcessId) -Force -ErrorAction SilentlyContinue
        }
        if ($processes) { Start-Sleep -Milliseconds 500 }
    } catch { }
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

function Get-AudioSplitChromePath {
    $chromeCommand = Get-Command 'chrome.exe' -CommandType Application -ErrorAction SilentlyContinue
    if ($chromeCommand) { return $chromeCommand.Source }

    $programFilesX86 = [Environment]::GetEnvironmentVariable('ProgramFiles(x86)')
    $candidates = @(
        (Join-Path $env:ProgramFiles 'Google\Chrome\Application\chrome.exe'),
        $(if ($programFilesX86) { Join-Path $programFilesX86 'Google\Chrome\Application\chrome.exe' }),
        (Join-Path $env:LOCALAPPDATA 'Google\Chrome\Application\chrome.exe')
    )
    foreach ($candidate in $candidates) {
        if ($candidate -and (Test-Path -LiteralPath $candidate -PathType Leaf)) { return $candidate }
    }
    return $null
}

function Open-AudioSplitPage([string]$url, [string]$chromePath) {
    if ($chromePath -and (Test-Path -LiteralPath $chromePath -PathType Leaf)) {
        Start-Process -FilePath $chromePath -ArgumentList @('--new-tab', $url)
    } else {
        Start-Process $url
    }
}

Stop-AudioSplitInstances
$endpoint = Find-AudioSplitEndpoint
$chromePath = Get-AudioSplitChromePath
Set-SetupStage "starting-server:$($endpoint.Port)"
$serverPort = $endpoint.Port
Write-Host "Starting AudioSplit Studio in the background at $($endpoint.Url)" -ForegroundColor Green
$serverLogDirectory = Join-Path $env:LOCALAPPDATA 'AudioSplit Studio\logs'
New-Item -ItemType Directory -Path $serverLogDirectory -Force | Out-Null
$serverStdout = Join-Path $serverLogDirectory 'server-output.log'
$serverStderr = Join-Path $serverLogDirectory 'server-error.log'
$serverArguments = "-m uvicorn app.main:app --host 127.0.0.1 --port $serverPort"
$serverProcess = Start-Process -FilePath $venvPython -ArgumentList $serverArguments -WorkingDirectory $workspace -WindowStyle Hidden -RedirectStandardOutput $serverStdout -RedirectStandardError $serverStderr -PassThru
$ready = $false
for ($attempt = 0; $attempt -lt 60; $attempt++) {
    if ($serverProcess.HasExited) { break }
    if ((Test-AudioSplitServer $serverPort) -eq 'current') { $ready = $true; break }
    Start-Sleep -Milliseconds 500
}
if (-not $ready) {
    if (-not $serverProcess.HasExited) { Stop-Process -Id $serverProcess.Id -Force -ErrorAction SilentlyContinue }
    throw "AudioSplit Studio server did not start on port $serverPort. See $serverStderr."
}
Set-SetupStage 'ready'
Open-AudioSplitPage (Get-AudioSplitLaunchUrl $endpoint.Url) $chromePath
