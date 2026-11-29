# AudioSplit Studio

**Separate a song, shape every stem, and export a stereo mix — right on your PC.**

[Lire la version française](README.md)

## App preview

### Home

![AudioSplit Studio home page](logo/photo_readme/home-page-AUDIOsplit.png)

### Studio

![Studio view with separated tracks](logo/photo_readme/studiopageaudiosplit.png)

## Get started

Download the repository, open PowerShell in the project folder, and run:

```powershell
powershell -ExecutionPolicy Bypass -File .\install-and-run.ps1
```

On the first run, the script installs Python 3.11, FFmpeg, and the required packages if needed, then opens AudioSplit Studio in your browser. It prints the local address it uses. Keep the PowerShell window open while the app is running; press `Ctrl+C` to stop the server.

Run the same command next time. It checks the existing setup and skips reinstalling dependencies when nothing has changed. If the usual port is busy, it selects an available port from 8000 to 8010.

> The automatic launcher is for Windows and uses `winget`. If `winget` is unavailable, install **App Installer** from the Microsoft Store. Internet access is needed for setup and the first Demucs model download.

## Make a mix

1. On **Home**, choose a separation mode and import an MP3, WAV, FLAC, M4A, or OGG file.
2. Start local processing. Simple mode produces vocals and accompaniment; detailed mode also separates drums, bass, and other instruments.
3. In **Studio**, listen to the stems and adjust each track’s volume, pan, mute, or Solo. Changes are heard immediately.
4. Export the result as a stereo WAV file.

Use the curves to automate volume, pan, and effects over time: add or drag points with the mouse. Each track’s **Fx** button opens the effects available for that track, such as EQ, compression, reverb, delay, or bass processing. These settings are included in playback, projects, and exports.

AudioSplit also analyzes a song’s tempo and key. In Studio, preview and apply tempo or key changes to the mix. Vocals and separately split drums are preserved during transposition.

Use the globe button in the top-right corner to switch the app between English and French.

## Projects and files

In **Projects**, create folders and save separations as projects. A project keeps the stems and mix settings; after the first save, changes are saved automatically every 10 seconds.

Everything stays on this computer, with no database and no upload of your music to an online service:

- Projects are in `data/library/` and remain available after restarting the app.
- Generated separations and temporary audio copies are in `data/jobs/` and `data/uploads/`.
- **Clear AudioSplit cache** removes temporary data, not the project library.

## Good to know

- Demucs currently runs on the CPU. The first separation downloads model weights; later runs may reuse the local cache.
- Files can be up to **512 MiB** and **15 minutes** long. Detailed separation and export can require substantial memory; the app blocks renders that exceed its safety limits.
- The temporary cache is limited to **10 GiB** and the project library to **20 GiB**.
- Exports are 16-bit PCM stereo WAV files.

## If startup fails

Run the setup command above again: it checks the environment and can repair dependencies. If PowerShell cannot find `winget`, install **App Installer**. If every port from 8000 to 8010 is occupied, close the other AudioSplit instance or the application using those ports, then try again.

## Technical logs

Open **Settings → Technical logs** to review or download recent server and browser errors. If an error shows a reference, look for it in the log. **Hide personal file paths** is enabled by default and applies to the preview and the download. Review the file before sharing it.

Logs are stored locally in `data/logs/`. AudioSplit rotates log files to limit their size. Clearing the audio cache keeps the logs.

## Automated tests

From PowerShell, use the AudioSplit virtual environment with Python 3.11.

```powershell
.\.venv\Scripts\python.exe -m pip install -r requirements-dev.txt
.\.venv\Scripts\python.exe -m playwright install chromium --only-shell
.\.venv\Scripts\python.exe -m ruff check app tests
.\.venv\Scripts\python.exe -m pytest
```

GitHub Actions runs Ruff, JavaScript syntax checks with Node.js, and the Pytest suite on every push and pull request. The Chromium tests cover WAV import, playback, stereo export, and saving and reopening a project.

The tests use generated WAVs and temporary directories. Demucs and FFmpeg are simulated. To run only the tests that do not require a browser, add `-m 'not browser'` to the Pytest command.

## Code layout

- `app/main.py` assembles the FastAPI application and serves the interface.
- `app/api/routes/` contains project, separation, transformation, and diagnostics routes.
- `app/api/middleware/` centralizes request size limits and local HTTP protections.
- `app/services/` contains project storage, audio runtime, engines, temporary state, and logs.
- `app/static/js/features/` groups the music analysis, tempo/key, and modal setup controllers.
- `app/static/js/ui/` contains shared interface elements such as the Dynamic Island; `app/static/js/effects/` contains audio effects.
- `tests/` contains API, audio, and browser tests.

## Contributing

The server uses Python and FastAPI; Demucs handles source separation. The interface and Web Audio mixer are in `app/static/`. API routes and the local project library are split into modules under `app/`. The app does not use a database.

The Windows launcher uses Python 3.11 and `requirements-windows-py311.lock` for pinned dependencies. Direct dependencies are listed in `requirements.txt`.

## License

The project code is licensed under [MIT](LICENSE). Third-party dependencies retain their respective licenses.
