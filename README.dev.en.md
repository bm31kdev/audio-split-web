# Contributing to AudioSplit Studio

This guide is for people who want to set up the development environment, change the code, or contribute improvements. To install and use the app, see the [user guide](README.en.md).

[Guide en français](README.dev.md) · [GitHub repository](https://github.com/bm31kdev/audio-split) · [Issues](https://github.com/bm31kdev/audio-split/issues)

## Prerequisites

- 64-bit Windows, PowerShell, and Git.
- Python **3.11** and FFmpeg. The launch script can install them with `winget` if they are missing.
- Node.js **24** for JavaScript syntax checks.
- An Internet connection for dependencies and audio models on first use.

## Set up the environment

Clone the repository and open PowerShell in its directory:

```powershell
git clone https://github.com/bm31kdev/audio-split.git
Set-Location .\audio-split
powershell -NoProfile -ExecutionPolicy Bypass -File .\install-and-run.ps1
```

The script configures the `.venv` virtual environment, installs the pinned dependencies, and starts the local app. It reuses the environment on later runs. Keep the PowerShell window open while developing; press **Ctrl+C** to stop the server.

Then install the test and quality tools:

```powershell
.\.venv\Scripts\python.exe -m pip install -r requirements-dev.txt
.\.venv\Scripts\python.exe -m playwright install chromium
```

## Architecture

- `app/main.py` configures the FastAPI application and web shell.
- `app/api/routes/` contains HTTP routes; `app/api/middleware/` contains request protections.
- `app/services/` holds local storage, projects, the engine registry, and audio operations.
- `app/static/` contains the HTML/CSS interface and native JavaScript modules.
- `tests/` contains API, unit, audio, and browser tests. Audio tools are mocked in tests that do not need real models.
- `.github/workflows/ci.yml` defines the Windows CI checks.

### Audio and timeline units

For future waveform editing, keep these units distinct:

- **Sample**: one numeric value for one audio channel at a given instant.
- **Audio frame**: the set of all channel samples at the same index. One frame lasts `1 / sampleRate`.
- **Timeline second**: a shared position across tracks, measured from the song origin. Use it for cross-track positions and user interactions.
- **Track position**: a track's offset from the timeline origin, expressed in seconds.

Frame indices are local to an `AudioBuffer` and start at zero. Convert a timeline position to a source frame with `round((timelineSeconds - trackOffsetSeconds) * sampleRate)`, then clamp it to `[0, buffer.length]`. Regions use **inclusive start, exclusive end** boundaries `[startFrame, endFrame)`, so their length is `endFrame - startFrame`. Do not confuse frame count with interleaved sample count (`frames * numberOfChannels`). Keep shared durations and positions in seconds so tracks with different sample rates stay aligned; quantize only at the boundary of the relevant buffer.

A non-destructive timeline selection is an immutable `{ startSeconds, endSeconds }` object in timeline seconds, with an exclusive end; `null` means no active selection. It contains neither an audio buffer nor sample indices. Both bounds must be finite and non-negative, and the end must be greater than the start. Convert its bounds to frames only when operating on a buffer, without modifying source audio.

Development data is written to `data/`. Do not submit user projects, audio files, downloaded models, logs, or compiled installers.

## Checks

Run Ruff and the standard Pytest suite:

```powershell
.\.venv\Scripts\python.exe -m ruff check app tests
.\.venv\Scripts\python.exe -m pytest -m "not slow"
```

Also check the syntax of every JavaScript module tracked by Git:

```powershell
$files = @(git ls-files -- 'app/static/*.js' 'app/static/**/*.js')
if ($LASTEXITCODE -ne 0 -or !$files.Count) { throw 'No JavaScript files found' }
foreach ($file in $files) {
    node --check $file
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
}
```

Browser tests use Chromium and are included in the suite not marked `slow`. Tests marked `slow` may need models or long-running processing; run them separately when your change affects them:

```powershell
.\.venv\Scripts\python.exe -m pytest -m slow
```

GitHub Actions runs Ruff, Pytest with `-m "not slow"`, and `node --check` on JavaScript modules for pushes and pull requests.

## Version and installer

`app/VERSION` is the source of truth for the local app version; the API and interface read it directly. The Inno Setup source for the installer is locally excluded from Git and still has its own version value, which must be updated manually before building a new installer. The local version is not a publication; users receive a version only when you create and publish a GitHub release with the matching tag (`vMAJOR.MINOR.PATCH`).

## Contributing

1. Open an issue to describe a problem or discuss a larger change.
2. Create a dedicated branch and open a pull request; do not push directly to `main`.
3. Wait for the repository owner’s approval before merging. [CODEOWNERS](.github/CODEOWNERS) identifies the repository owner.
4. Add targeted tests for changed behavior. For user-facing text, update both French and English translations.
5. Run the checks above and report their results in your pull request.
6. For user-visible changes, also update the [user guide](README.en.md).

**GitHub configuration required:** CODEOWNERS alone does not enforce approval. To make this mandatory, the owner must enable a branch rule for `main` under **Settings → Rules → Rulesets** (or **Branches**), require pull requests, at least one approval and code-owner approval, and restrict direct pushes. This requires an account with repository administrator permissions.

## License

The code is released under the [MIT License](LICENSE). Dependencies, models, and other third-party components remain subject to their own licenses.
