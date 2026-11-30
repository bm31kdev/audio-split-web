; Inno Setup definition for the per-user AudioSplit Studio installer.
; The Python audio runtime is provisioned on first launch by the existing
; install-and-run.ps1 bootstrapper, keeping this installer compact.

#define ProductName "AudioSplit Studio"
#define ProductVersion "1.7"
#define ProductPublisher "AudioSplit Studio"

[Setup]
AppId={{A15D7C9E-3F2A-4FA5-9E2F-71D1D2A910F7}
AppName={#ProductName}
AppVersion={#ProductVersion}
AppPublisher={#ProductPublisher}
DefaultDirName={localappdata}\Programs\AudioSplit Studio
DefaultGroupName={#ProductName}
DisableProgramGroupPage=yes
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
OutputDir=..\..
OutputBaseFilename=AudioSplitStudioSetup-v{#ProductVersion}
SetupIconFile=..\..\logo\audiosplit.ico
UninstallDisplayIcon={app}\logo\audiosplit.ico
UninstallDisplayName={#ProductName}
WizardStyle=modern
Compression=lzma2/ultra64
SolidCompression=yes
VersionInfoVersion=1.7.0.0
VersionInfoDescription=AudioSplit Studio Windows installer
VersionInfoProductName={#ProductName}
VersionInfoProductVersion={#ProductVersion}

[Languages]
Name: "french"; MessagesFile: "compiler:Languages\French.isl"

[Tasks]
Name: "desktopicon"; Description: "Créer un raccourci sur le Bureau"; GroupDescription: "Raccourcis :"; Flags: unchecked

[Files]
Source: "..\..\install-and-run.ps1"; DestDir: "{app}"; Flags: ignoreversion
Source: "..\..\requirements.txt"; DestDir: "{app}"; Flags: ignoreversion
Source: "..\..\requirements-windows-py311.lock"; DestDir: "{app}"; Flags: ignoreversion
Source: "first-run-ui.ps1"; DestDir: "{app}"; Flags: ignoreversion
Source: "..\..\app\*"; DestDir: "{app}\app"; Flags: ignoreversion recursesubdirs createallsubdirs; Excludes: "__pycache__\*,*.pyc,*.pyo"
Source: "..\..\logo\audiosplit.ico"; DestDir: "{app}\logo"; Flags: ignoreversion
Source: "..\..\logo\logov2snas fond !.png"; DestDir: "{app}\logo"; Flags: ignoreversion

[Icons]
Name: "{autoprograms}\{#ProductName}"; Filename: "{sys}\WindowsPowerShell\v1.0\powershell.exe"; Parameters: "-NoProfile -STA -ExecutionPolicy Bypass -File ""{app}\first-run-ui.ps1"""; WorkingDir: "{app}"; IconFilename: "{app}\logo\audiosplit.ico"
Name: "{autodesktop}\{#ProductName}"; Filename: "{sys}\WindowsPowerShell\v1.0\powershell.exe"; Parameters: "-NoProfile -STA -ExecutionPolicy Bypass -File ""{app}\first-run-ui.ps1"""; WorkingDir: "{app}"; IconFilename: "{app}\logo\audiosplit.ico"; Tasks: desktopicon

[Run]
Filename: "{sys}\WindowsPowerShell\v1.0\powershell.exe"; Parameters: "-NoProfile -STA -ExecutionPolicy Bypass -File ""{app}\first-run-ui.ps1"""; WorkingDir: "{app}"; Description: "Lancer AudioSplit Studio"; Flags: postinstall nowait skipifsilent
