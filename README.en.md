# AudioSplit Studio

**Separate a song into stems, shape your mix, and export a stereo WAV.** AudioSplit Studio 1.9 runs on your Windows computer: audio files, projects, and processing stay local.

[Lire ce guide en français](README.md) · [GitHub repository](https://github.com/bm31kdev/audio-split) · [Downloads and releases](https://github.com/bm31kdev/audio-split/releases)

## Overview

AudioSplit Studio is a local audio workstation that brings stem separation, a project library, and mixing tools together in your browser. The server and audio models run on your PC; songs are not sent to a cloud service. An Internet connection is still needed to install dependencies and download models the first time they are used.

### Separate a song

Import an **MP3, WAV, FLAC, M4A, or OGG** file, then choose a separation mode:

- **Vocals + accompaniment** for two stems.
- **Detailed separation** for vocals, drums, bass, and other instruments.
- **Six stems** for vocals, drums, bass, guitar, piano, and other instruments. This option is experimental: guitar and piano stems may contain bleed from other instruments.

Settings offer several Demucs models, including variants that favor speed or precision. Choose **Automatic**, **NVIDIA GPU**, or **CPU** as the compute device. Automatic mode uses CUDA when a compatible GPU is available and otherwise uses the CPU. If GPU memory runs short, AudioSplit can retry with shorter segments and explain the recovery options.

### Mix and transform tracks

In Studio, each track has playback, volume, pan, mute, Solo, and effects controls. Add effects such as EQ, filters, compression, reverb, delay, and stereo width. Automation curves let you change settings over the course of a song.

Studio also includes:

- **Tempo** adjustment for the mix and key transposition for an individual track.
- **Music analysis** that estimates BPM and key and lets you review or correct the results.
- **8D spatialization** with up to five positions. Shape the path between positions and listen with headphones.
- **AI refinement**, a second separation pass intended to reduce bleed between stems. The source files and original project remain intact.
- **Track smoothing** with intensity, clarity, and transient controls. It is reversible, and its settings are saved with the project.
- Undo and redo, plus customizable keyboard shortcuts for playback, seeking, zooming, and cutting.
- **16-bit PCM stereo WAV** export, with peak protection when needed.

### Save and find projects

The **Projects** page organizes your work in a local library. Create folders, search and sort projects, and rename, delete, import, or export a complete project archive. Mix settings—including tracks, effects, curves, transformations, spatialization, and smoothing—are saved with the project. The active project is saved automatically after its first save; interrupted saves can be recovered on restart.

## App tour

### Home — import and separate

![AudioSplit Studio home page](logo/photo_readme/home-page-AUDIOsplit.png)

Choose a file and separation mode, and select a model in **Settings** if needed. A model’s first download has its own progress indicator, separate from separation progress.

### Projects — organize and reopen your work

![AudioSplit Studio Projects page](logo/photo_readme/projectpage-audiosplit.png)

Create folders, filter the library by search or sort order, and reopen saved projects. Archives let you transfer or back up a complete project.

### Studio — listen and shape the mix

![Separated tracks in Studio](logo/photo_readme/studiopageaudiosplit.png)

Listen to stems, adjust their sound, add effects, and automate settings over time. Changes to a saved project are saved automatically.

## Install and launch on Windows

AudioSplit Studio is designed for 64-bit Windows. PowerShell and an Internet connection are needed during setup; **winget** (*App Installer*) is used to install Python or FFmpeg if they are missing.

### Windows installer

Visit [Downloads and releases](https://github.com/bm31kdev/audio-split/releases) and use the Windows installer published with the release you want, if one is available. The installer uses a per-user location and creates a launch shortcut. Locally built executables are not included in the repository.

If Windows shows a SmartScreen warning, make sure the file came from the official releases page. An unsigned installer may trigger this warning; do not disable Microsoft Defender to proceed. To report a detection you believe is a false positive, use Microsoft’s [file submission form](https://www.microsoft.com/wdsi/filesubmission).

### Run from source

1. Install Git and open PowerShell.
2. Clone the repository and enter its folder:

```powershell
git clone https://github.com/bm31kdev/audio-split.git
Set-Location .\audio-split
```

3. Run the setup and launch script:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\install-and-run.ps1
```

On the first run, the script checks for or installs **Python 3.11** and **FFmpeg**, creates the `.venv` virtual environment, installs the pinned dependencies, and validates the audio engine. It then starts the local server and opens the app in your browser. The selected model’s weights may download separately the first time you use it.

For later sessions, run the same command. The script checks the installation and reuses an existing instance if one is already running. Keep the PowerShell window open while using the app; press **Ctrl+C** to stop the server. If the launcher finds an outdated instance, stop it in its PowerShell window and run the script again.

## Data, privacy, and limits

AudioSplit Studio does not require an account or a remote database. Audio processing runs locally and songs are not uploaded. Downloaded models are kept in a local cache for later use.

- In an installed build, the project library is under `%LOCALAPPDATA%\AudioSplit Studio\data\library`. It is separate from the application folder; the uninstaller explicitly asks whether you also want to remove local data.
- When running from source, data is stored in the repository’s `data/` folder: `library/` for projects, `jobs/` and `uploads/` for temporary processing, and `logs/` for technical logs.
- **Clear AudioSplit cache** removes temporary data, not the project library.

| Limit | Value |
| --- | ---: |
| Maximum imported audio file size | 512 MiB |
| Maximum audio duration | 15 minutes |
| Maximum temporary cache size | 10 GiB |
| Maximum project library size | 20 GiB |
| Maximum project archive size | 2 GiB |
| Export format | 16-bit PCM stereo WAV |

Separation and rendering can take time and use substantial memory, especially with detailed models, six stems, or CPU processing.

## Troubleshooting

- **`winget` is not found:** install *App Installer* from the Microsoft Store, reopen PowerShell, and run the script again.
- **First launch takes a while:** the Python environment, PyTorch, and audio dependencies must be prepared; the separation model may also need to download separately.
- **A local port is already in use:** the launcher searches ports 8000 through 8010. Stop an older instance if the script asks you to.
- **The GPU runs out of memory:** choose **CPU** in **Settings**, or retry the separation using the recovery option shown by the app.
- **A save or separation fails:** open **Settings → Technical logs**. Logs are stored locally; personal paths are hidden when sharing by default.
- **You just updated the source:** stop the server with **Ctrl+C**, run the script again, then hard-refresh the page with **Ctrl+F5**.

## Development and checks

The backend uses Python and FastAPI; the interface uses native JavaScript modules in `app/static/`. HTTP routes are in `app/api/routes/`, request protections are in `app/api/middleware/`, and storage and processing services are in `app/services/`.

With Python 3.11 installed, install the development dependencies:

```powershell
python -m pip install -r requirements-dev.txt
```

Run Ruff and the fast test suite:

```powershell
python -m ruff check app tests
python -m pytest -m "not slow"
```

Browser tests use Chromium through Playwright. Install the browser in a development environment with:

```powershell
python -m playwright install chromium
```

To check the syntax of every JavaScript module tracked by Git, use Node.js 24:

```powershell
$files = @(git ls-files -- 'app/static/*.js' 'app/static/**/*.js')
foreach ($file in $files) {
    node --check $file
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
}
```

GitHub Actions runs Ruff, Pytest tests not marked `slow`, and `node --check` on JavaScript modules for pushes and pull requests.

## License

AudioSplit Studio code is released under the [MIT License](LICENSE). Models, libraries, and other third-party dependencies remain subject to their own licenses.

To report a problem or suggest an improvement, open a [GitHub issue](https://github.com/bm31kdev/audio-split/issues).
