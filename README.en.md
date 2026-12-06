# AudioSplit Studio

**Split a song into stems, shape the mix, and export a stereo WAV.** AudioSplit Studio runs locally on Windows: your files and projects stay on your computer.

[Lire le guide en français](README.md) · [GitHub repository](https://github.com/bm31kdev/audio-split)

## The three pages

### Home — import and separate

![AudioSplit Studio home page](logo/photo_readme/home-page-AUDIOsplit.png)

Choose an MP3, WAV, FLAC, M4A, or OGG file, then select a separation mode: **Vocals + accompaniment** or **Vocals, drums, bass, and instruments**. Choose the model and manage its download in **Settings**. After separation, the music analysis can suggest the BPM and key for you to review before applying.

### Projects — organize and reopen your work

![AudioSplit Studio Projects page](logo/photo_readme/projectpage-audiosplit.png)

The **Projects** page is your local library. Create folders, save separations and their settings, then reopen a project in Studio. You can also search, sort, rename, delete, import, or export a project. After the first save, changes to the active project are saved automatically every 10 seconds.

### Studio — listen and shape the mix

![Separated tracks in Studio](logo/photo_readme/studiopageaudiosplit.png)

Each track has playback, volume, pan, mute, and Solo controls. Automation curves control volume and effects over time; their percentage values go up to **200**. EQ stays in decibels and pan stays in left/right values. Each track’s **Fx** button opens the effects available for that track.

Studio also includes tempo, single-track key transposition, 8D spatialization (up to five positions), AI track refinement, undo/redo, and stereo WAV export. Press **R** twice during playback to create a temporary volume dip on the track under the pointer. 8D is best heard with headphones.

## Install and launch on Windows

You need Windows, PowerShell, and `winget` (included with **App Installer**). An Internet connection is required for setup and the first download of a model.

To install without cloning the repository, download **AudioSplitStudioSetup-v1.7.exe** from the [v1.7 release](https://github.com/bm31kdev/audio-split/releases/tag/v1.7), then run it. The first launch prepares the audio environment automatically; allow about **5 to 15 minutes**, depending on your PC and connection.

1. Download or clone the repository, then open PowerShell in the `audio-split` folder.
2. Run:

```powershell
powershell -ExecutionPolicy RemoteSigned -File .\install-and-run.ps1
```

On the first run, the script installs or checks Python 3.11 and FFmpeg, creates the virtual environment, and installs the project’s pinned dependencies. It then validates the audio engine and opens the app in your browser. The selected model’s weights may download separately the first time you use it.

For later launches, run the same command. The script checks the setup and reuses an existing instance if one is already running. Keep the PowerShell window open while using the app; press **Ctrl+C** to stop the server. If the launcher reports an outdated instance, stop it in its PowerShell window and run the command again.

## Windows security

The current installer is not digitally signed. Windows may show a SmartScreen reputation warning even when no antivirus has identified the file as malicious. Do not disable Defender to install it. If Defender names AudioSplit as a threat, note the exact detection name and submit the file to Microsoft for analysis: [report a false positive](https://www.microsoft.com/wdsi/filesubmission).
## Storage and limits

AudioSplit Studio has no database and does not send music to a cloud service. Working files are kept in `data/`:

- `data/library/` stores saved projects, their sources, and separated tracks.
- `data/jobs/` and `data/uploads/` store temporary separations and audio copies.
- `data/logs/` stores local technical logs.

**Clear AudioSplit cache** removes temporary data; it does not delete the project library. Current limits are **512 MiB** and **15 minutes** per audio file, **10 GiB** for the temporary cache, and **20 GiB** for the project library. Exports are 16-bit PCM stereo WAV files.

Demucs models currently run on the CPU. Detailed separation and audio rendering can take time and require substantial memory. Downloaded models stay in the local cache for later use.

## Troubleshooting

- **`winget` is not found:** install *App Installer* from the Microsoft Store, reopen PowerShell, and run the setup script again.
- **A port is already in use:** the launcher searches ports 8000 to 8010. Stop an older instance if prompted.
- **A save or separation fails:** open **Settings → Technical logs**. The local log contains technical details; personal paths are hidden by default when sharing.
- **You just updated the code:** stop the server with `Ctrl+C`, run the setup script again, then hard-refresh the page with `Ctrl+F5`.

## Code checks

The server uses Python, FastAPI, and Demucs. The interface, mixer, and effects are in `app/static/`. HTTP routes are in `app/api/routes/`, HTTP protections in `app/api/middleware/`, and local storage in `app/services/`.

Run the checks from PowerShell:

```powershell
\.venv\Scripts\python.exe -m pip install -r requirements-dev.txt
\.venv\Scripts\python.exe -m ruff check app tests
\.venv\Scripts\python.exe -m pytest -m "not slow"
```

GitHub Actions runs Ruff, the fast pytest suite, and JavaScript syntax checks on pushes and pull requests. Tests marked `slow` are excluded by default.

## License

AudioSplit Studio code is licensed under [MIT](LICENSE). Third-party dependencies keep their respective licenses.
