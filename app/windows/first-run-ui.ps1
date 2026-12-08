[CmdletBinding()]
param([switch]$SkipServer)

$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing

[System.Windows.Forms.Application]::EnableVisualStyles()
[System.Windows.Forms.Application]::SetCompatibleTextRenderingDefault($false)

$isEnglish = [System.Globalization.CultureInfo]::CurrentUICulture.TwoLetterISOLanguageName -eq 'en'
$text = if ($isEnglish) {
    @{
        Title = 'AudioSplit Studio'; Heading = 'Starting AudioSplit Studio';
        Subtitle = 'Local audio studio · starting the audio engine';
        Initial = 'Checking Python 3.11 and FFmpeg.'; Cancel = 'Cancel'; Close = 'Close';
        Preparing = 'Preparing Python and FFmpeg…'; Environment = 'Creating the audio environment…';
        Dependencies = 'Installing audio components. This can take a while…';
        Validating = 'Checking the audio engine…'; Starting = 'Starting the local studio…';
        EstimateChecking = 'First setup: about 5–15 minutes, depending on your PC and connection.';
        EstimateEnvironment = 'Estimated time remaining: about 4–12 minutes.';
        EstimateDependencies = 'Estimated time remaining: about 3–12 minutes, depending on your connection.';
        EstimateValidating = 'Estimated time remaining: about 1 minute.';
        EstimateAudio = 'Estimated time remaining: about 30 seconds to 2 minutes.';
        EstimateStarting = 'Estimated time remaining: a few seconds.';
        EstimatePreparing = 'Calculating an estimate from this PC and its download speed…';
        EstimateRemaining = 'Estimated remaining: {0}–{1} · may vary';
        EstimateOverrun = 'Setup is taking longer than estimated; updating the time…';
        ProfilePending = 'Preparing your PC and connection estimate…';
        ProfileFormat = 'PC: {0} · {1} logical cores · {2} GB RAM · {3} Mbps download';
        SpeedUnavailable = 'download speed unavailable';
        SpeedNotNeeded = 'not measured (already installed)';
        Ready = 'AudioSplit Studio is ready'; ReadyDetail = 'Opening the studio in your browser.';
        Cancelled = 'Setup cancelled'; CancelledDetail = 'Run the shortcut again to continue setup.';
        Failed = 'AudioSplit Studio could not start'; FailedDetail = 'Check your connection and free disk space, then reopen the shortcut. If it fails again, open the setup logs for details.';
        OpenLog = 'Open setup logs'
    }
} else {
    @{
        Title = 'AudioSplit Studio'; Heading = "Démarrage d'AudioSplit Studio";
        Subtitle = 'Studio audio local · démarrage du moteur';
        Initial = 'Vérification de Python 3.11 et FFmpeg.'; Cancel = 'Annuler'; Close = 'Fermer';
        Preparing = 'Préparation de Python et FFmpeg…'; Environment = "Création de l'environnement audio…";
        Dependencies = 'Installation des composants audio. Cela peut prendre un moment…';
        Validating = 'Vérification du moteur audio…'; Starting = 'Démarrage du studio local…';
        EstimateChecking = 'Premier lancement : environ 5 à 15 min selon le PC et la connexion.';
        EstimateEnvironment = 'Temps restant estimé : environ 4 à 12 min.';
        EstimateDependencies = 'Temps restant estimé : environ 3 à 12 min selon la connexion.';
        EstimateValidating = 'Temps restant estimé : environ 1 min.';
        EstimateAudio = 'Temps restant estimé : environ 30 s à 2 min.';
        EstimateStarting = 'Temps restant estimé : quelques secondes.';
        EstimatePreparing = 'Calcul du temps selon le PC et son débit de téléchargement…';
        EstimateRemaining = 'Temps restant estimé : {0} à {1} · variable';
        EstimateOverrun = 'La préparation dépasse le temps prévu; le calcul est actualisé…';
        ProfilePending = 'Analyse du PC et de la vitesse de connexion…';
        ProfileFormat = 'PC : {0} · {1} cœurs · {2} Go RAM · débit descendant {3} Mbit/s';
        SpeedUnavailable = 'débit non mesuré';
        SpeedNotNeeded = 'non mesuré (déjà installé)';
        Ready = 'AudioSplit Studio est prêt'; ReadyDetail = 'Ouverture du studio dans le navigateur.';
        Cancelled = 'Installation annulée'; CancelledDetail = 'Relance le raccourci pour reprendre l''installation.';
        Failed = 'AudioSplit Studio n''a pas pu démarrer'; FailedDetail = 'Vérifie la connexion et la place disponible sur le disque, puis relance le raccourci. Si le problème persiste, ouvre les journaux de préparation.';
        OpenLog = 'Ouvrir les journaux'
    }
}

$logDirectory = Join-Path $env:LOCALAPPDATA 'AudioSplit Studio\logs'
New-Item -ItemType Directory -Path $logDirectory -Force | Out-Null
$modelDirectory = Join-Path $env:LOCALAPPDATA 'AudioSplit Studio\models'
$env:AUDIOSPLIT_INSTALLED = '1'
$env:TORCH_HOME = Join-Path $modelDirectory 'torch'
$env:AUDIO_SEPARATOR_MODEL_DIR = Join-Path $modelDirectory 'audio-separator'
$logPath = Join-Path $logDirectory 'first-run.log'
"--- $(Get-Date -Format 'yyyy-MM-dd HH:mm:ss') ---" | Set-Content -LiteralPath $logPath -Encoding UTF8

$form = [System.Windows.Forms.Form]::new()
$form.Text = $text.Title
$form.ClientSize = [System.Drawing.Size]::new(600, 286)
$form.StartPosition = [System.Windows.Forms.FormStartPosition]::CenterScreen
$form.FormBorderStyle = [System.Windows.Forms.FormBorderStyle]::FixedDialog
$form.MaximizeBox = $false
$form.MinimizeBox = $false
$form.BackColor = [System.Drawing.Color]::FromArgb(18, 20, 25)
$form.ForeColor = [System.Drawing.Color]::FromArgb(238, 240, 244)
$form.Font = [System.Drawing.Font]::new('Segoe UI', 9)

$iconPath = Join-Path $PSScriptRoot 'logo\audiosplit.ico'
if (Test-Path -LiteralPath $iconPath) { $form.Icon = [System.Drawing.Icon]::new($iconPath) }

$logoPath = Join-Path $PSScriptRoot 'logo\audiosplit-logo.png'
if (Test-Path -LiteralPath $logoPath) {
    $logo = [System.Drawing.Image]::FromFile($logoPath)
    $picture = [System.Windows.Forms.PictureBox]::new()
    $picture.Image = $logo
    $picture.SizeMode = [System.Windows.Forms.PictureBoxSizeMode]::Zoom
$picture.Location = [System.Drawing.Point]::new(28, 22)
    $picture.Size = [System.Drawing.Size]::new(56, 56)
    $form.Controls.Add($picture)
}

$heading = [System.Windows.Forms.Label]::new()
$heading.Text = $text.Heading
$heading.Location = [System.Drawing.Point]::new(100, 24)
$heading.Size = [System.Drawing.Size]::new(460, 28)
$heading.Font = [System.Drawing.Font]::new('Segoe UI Semibold', 15)
$form.Controls.Add($heading)

$subtitle = [System.Windows.Forms.Label]::new()
$subtitle.Text = $text.Subtitle
$subtitle.Location = [System.Drawing.Point]::new(101, 54)
$subtitle.Size = [System.Drawing.Size]::new(460, 20)
$subtitle.ForeColor = [System.Drawing.Color]::FromArgb(156, 162, 174)
$form.Controls.Add($subtitle)

$status = [System.Windows.Forms.Label]::new()
$status.Text = $text.Initial
$status.Location = [System.Drawing.Point]::new(30, 99)
$status.Size = [System.Drawing.Size]::new(540, 25)
$status.Font = [System.Drawing.Font]::new('Segoe UI Semibold', 10)
$form.Controls.Add($status)

$progress = [System.Windows.Forms.ProgressBar]::new()
$progress.Location = [System.Drawing.Point]::new(30, 135)
$progress.Size = [System.Drawing.Size]::new(540, 10)
$progress.Style = [System.Windows.Forms.ProgressBarStyle]::Marquee
$progress.MarqueeAnimationSpeed = 24
$form.Controls.Add($progress)

$footer = [System.Windows.Forms.Label]::new()
$footer.Text = $text.EstimatePreparing
$footer.Location = [System.Drawing.Point]::new(30, 159)
$footer.Size = [System.Drawing.Size]::new(540, 22)
$footer.ForeColor = [System.Drawing.Color]::FromArgb(207, 255, 74)
$footer.Font = [System.Drawing.Font]::new('Segoe UI Semibold', 9)
$form.Controls.Add($footer)

$profile = [System.Windows.Forms.Label]::new()
$profile.Text = $text.ProfilePending
$profile.Location = [System.Drawing.Point]::new(30, 187)
$profile.Size = [System.Drawing.Size]::new(540, 22)
$profile.ForeColor = [System.Drawing.Color]::FromArgb(156, 162, 174)
$form.Controls.Add($profile)

$openLog = [System.Windows.Forms.Button]::new()
$openLog.Text = $text.OpenLog
$openLog.Location = [System.Drawing.Point]::new(30, 238)
$openLog.Size = [System.Drawing.Size]::new(142, 32)
$openLog.FlatStyle = [System.Windows.Forms.FlatStyle]::Flat
$openLog.FlatAppearance.BorderColor = [System.Drawing.Color]::FromArgb(66, 72, 82)
$openLog.BackColor = [System.Drawing.Color]::FromArgb(31, 34, 41)
$openLog.ForeColor = $form.ForeColor
$openLog.Visible = $false
$openLog.Add_Click({ Start-Process -FilePath 'explorer.exe' -ArgumentList "`"$logDirectory`"" })
$form.Controls.Add($openLog)

$action = [System.Windows.Forms.Button]::new()
$action.Text = $text.Cancel
$action.Location = [System.Drawing.Point]::new(454, 235)
$action.Size = [System.Drawing.Size]::new(116, 36)
$action.FlatStyle = [System.Windows.Forms.FlatStyle]::Flat
$action.FlatAppearance.BorderSize = 0
$action.BackColor = [System.Drawing.Color]::FromArgb(207, 255, 74)
$action.ForeColor = [System.Drawing.Color]::FromArgb(22, 25, 28)
$action.Font = [System.Drawing.Font]::new('Segoe UI Semibold', 9)
$form.Controls.Add($action)

$script:child = $null
$script:childStarted = $false
$script:ready = $false
$script:failed = $false
$script:cancelling = $false
$script:readyCloseAt = [DateTime]::MaxValue
$script:probePort = $null
$script:nextProbeAt = [DateTime]::MinValue
$script:lastStage = ''
$script:etaPhase = ''
$script:etaUpdatedAt = ''
$script:etaDeadline = [DateTime]::MinValue
$script:etaOverrunAt = [DateTime]::MinValue

function Format-EstimateDuration([int]$seconds) {
    $seconds = [math]::Max(0, $seconds)
    if ($seconds -lt 60) { return "$seconds s" }
    $minutes = [math]::Floor($seconds / 60)
    $remainingSeconds = $seconds % 60
    if ($remainingSeconds -lt 10) { return "$minutes min" }
    return "$minutes min $remainingSeconds s"
}

function Set-Ready {
    if ($script:ready) { return }
    $script:ready = $true
    $status.Text = $text.Ready
    $status.ForeColor = [System.Drawing.Color]::FromArgb(207, 255, 74)
    $footer.Text = $text.ReadyDetail
    $progress.Style = [System.Windows.Forms.ProgressBarStyle]::Blocks
    $progress.Value = 100
    $action.Text = $text.Close
    $script:readyCloseAt = [DateTime]::Now.AddMilliseconds(900)
}

function Set-Failed {
    $script:failed = $true
    $status.Text = $text.Failed
    $status.ForeColor = [System.Drawing.Color]::FromArgb(255, 126, 126)
    $footer.Text = $text.FailedDetail
    $progress.Style = [System.Windows.Forms.ProgressBarStyle]::Blocks
    $progress.Value = 0
    $openLog.Visible = $true
    $action.Text = $text.Close
}

function Update-StatusFromStage([string]$stage) {
    if ([string]::IsNullOrWhiteSpace($stage) -or $stage -eq $script:lastStage) { return }
    $script:lastStage = $stage
    switch -Regex ($stage) {
        '^checking-runtime$' { $status.Text = $text.Preparing; break }
        '^creating-environment$' { $status.Text = $text.Environment; break }
        '^installing-dependencies$' { $status.Text = $text.Dependencies; break }
        '^validating-installation$' { $status.Text = $text.Validating; break }
        '^validating-audio$' { $status.Text = $text.Validating; break }
        '^starting-server:(\d+)$' {
            $script:probePort = [int]$Matches[1]
            $status.Text = $text.Starting
            break
        }
    }
}

$timer = [System.Windows.Forms.Timer]::new()
$timer.Interval = 250
$timer.Add_Tick({
  try {
    if (Test-Path -LiteralPath $telemetryPath) {
        try {
            $telemetry = [System.IO.File]::ReadAllText($telemetryPath, [System.Text.Encoding]::UTF8) | ConvertFrom-Json
            $processor = ([string]$telemetry.Processor -replace '\s+', ' ').Trim()
            if ($processor.Length -gt 34) { $processor = $processor.Substring(0, 31) + '…' }
            if ([string]::IsNullOrWhiteSpace($processor)) { $processor = 'CPU' }
            $memory = if ([double]$telemetry.MemoryGiB -gt 0) { '{0:0.#}' -f [double]$telemetry.MemoryGiB } else { '—' }
            $speed = if (-not $telemetry.SpeedSampled) { $text.SpeedNotNeeded } elseif ($null -ne $telemetry.DownloadMbps) { '{0:0.#}' -f [double]$telemetry.DownloadMbps } else { $text.SpeedUnavailable }
            $profile.Text = $text.ProfileFormat -f $processor, [int]$telemetry.LogicalCores, $memory, $speed
            if (-not $script:ready -and -not $script:failed -and -not $script:cancelling -and $null -ne $telemetry.RemainingSeconds) {
                $phase = [string]$telemetry.Phase
                $updatedAt = [string]$telemetry.UpdatedUtc
                if ($phase -ne $script:etaPhase -or $updatedAt -ne $script:etaUpdatedAt) {
                    $script:etaPhase = $phase
                    $script:etaUpdatedAt = $updatedAt
                    $script:etaDeadline = [DateTime]::Now.AddSeconds([math]::Max(0, [int]$telemetry.RemainingSeconds))
                }
                $remaining = [math]::Max(0, [int][math]::Ceiling(($script:etaDeadline - [DateTime]::Now).TotalSeconds))
                if ($remaining -eq 0 -and $phase -ne 'ready') {
                    if ([DateTime]::Now -ge $script:etaOverrunAt) {
                        $footer.Text = $text.EstimateOverrun
                        $script:etaOverrunAt = [DateTime]::Now.AddSeconds(5)
                    }
                } else {
                    $low = [math]::Max(1, [int][math]::Floor($remaining * 0.8))
                    $high = [math]::Max($low, [int][math]::Ceiling($remaining * 1.3))
                    $footer.Text = $text.EstimateRemaining -f (Format-EstimateDuration $low), (Format-EstimateDuration $high)
                }
            }
        } catch { }
    }
    if (Test-Path -LiteralPath $stagePath) {
        $currentStage = [System.IO.File]::ReadAllText($stagePath, [System.Text.Encoding]::UTF8).Trim()
        Update-StatusFromStage $currentStage
        if ($currentStage -eq 'ready') { Set-Ready }
    }

    if ($script:probePort -and [DateTime]::Now -ge $script:nextProbeAt -and -not $script:ready) {
        $script:nextProbeAt = [DateTime]::Now.AddSeconds(1)
        try {
            $schema = Invoke-RestMethod -Uri "http://127.0.0.1:$($script:probePort)/openapi.json" -TimeoutSec 1
            if ($schema.info.title -eq 'AudioSplit Studio') { Set-Ready }
        } catch { }
    }

    if ($script:childStarted -and $script:child.HasExited -and -not $script:ready -and -not $script:cancelling) {
        $script:child.WaitForExit()
        if ($script:child.ExitCode -eq 0) { Set-Ready } else { Set-Failed }
    }
    if ($script:ready -and [DateTime]::Now -ge $script:readyCloseAt) { $form.Close() }
  } catch {
    $failureDetails = ($_ | Out-String).Trim()
    Add-Content -LiteralPath $logPath -Value $failureDetails -Encoding UTF8
    $script:failed = $true
    $status.Text = $text.Failed
    $footer.Text = $text.FailedDetail
    $progress.Style = [System.Windows.Forms.ProgressBarStyle]::Blocks
    $progress.Value = 0
    $openLog.Visible = $true
    $action.Text = $text.Close
  }
})

$action.Add_Click({
    if ($script:ready -or $script:failed -or $script:cancelling) { $form.Close(); return }
    if ($script:childStarted -and -not $script:child.HasExited) {
        $script:cancelling = $true
        $action.Enabled = $false
        $status.Text = $text.Cancelled
        $footer.Text = $text.CancelledDetail
        $null = Start-Process -FilePath (Join-Path $env:WINDIR 'System32\taskkill.exe') -ArgumentList @('/T','/F','/PID',[string]$script:child.Id) -WindowStyle Hidden -Wait -PassThru
    }
    $form.Close()
})

$scriptPath = Join-Path $PSScriptRoot 'install-and-run.ps1'
$powershellPath = Join-Path $env:WINDIR 'System32\WindowsPowerShell\v1.0\powershell.exe'
$stdoutPath = Join-Path $logDirectory 'first-run-output.log'
$stderrPath = Join-Path $logDirectory 'first-run-error.log'
$stagePath = Join-Path $logDirectory 'first-run-stage.txt'
$telemetryPath = Join-Path $logDirectory 'first-run-telemetry.json'
[System.IO.File]::WriteAllText($stdoutPath, '')
[System.IO.File]::WriteAllText($stderrPath, '')
[System.IO.File]::WriteAllText($telemetryPath, '')
# A previous successful launch must not make a failed new launch appear ready.
[System.IO.File]::WriteAllText($stagePath, 'checking-runtime')
$arguments = '-NoProfile -ExecutionPolicy RemoteSigned -File "' + $scriptPath + '" -ProgressFile "' + $stagePath + '"'
if ($SkipServer) { $arguments += ' -SkipServer' }
if (-not (Test-Path -LiteralPath $scriptPath -PathType Leaf)) {
    "Missing setup script: $scriptPath" | Add-Content -LiteralPath $logPath -Encoding UTF8
    Set-Failed
} else { try {
    $originalModulePath = $env:PSModulePath
    $windowsModulePath = Join-Path $env:WINDIR 'System32\WindowsPowerShell\v1.0\Modules'
    try {
        $env:PSModulePath = $windowsModulePath + ';' + $originalModulePath
        $script:child = Start-Process -FilePath $powershellPath -ArgumentList $arguments -WorkingDirectory $PSScriptRoot -WindowStyle Hidden -RedirectStandardOutput $stdoutPath -RedirectStandardError $stderrPath -PassThru -ErrorAction Stop
    } finally {
        $env:PSModulePath = $originalModulePath
    }
    $script:childStarted = $true
    $timer.Start()
} catch {
    "Launcher error: $($_.Exception.Message)" | Add-Content -LiteralPath $logPath -Encoding UTF8
    Set-Failed
} }

try { [void]$form.ShowDialog() }
catch {
    $failureDetails = ($_ | Out-String).Trim()
    Add-Content -LiteralPath $logPath -Value $failureDetails -Encoding UTF8
    throw
}
$timer.Stop()
$timer.Dispose()
if ($picture) { $picture.Image.Dispose(); $picture.Dispose() }
$form.Dispose()
if ($script:child) { $script:child.Dispose() }
