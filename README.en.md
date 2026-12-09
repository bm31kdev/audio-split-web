# AudioSplit Studio

**Separate a song into stems, shape your mix, and export a stereo WAV.**

[Français](README.md) · [Developer guide](README.dev.en.md) · [GitHub repository](https://github.com/bm31kdev/audio-split)

## Install AudioSplit Studio

1. Open the [Downloads and releases](https://github.com/bm31kdev/audio-split/releases) page.
2. Download the Windows **`.exe` installer** for the version you want.
3. Double-click the **`.exe`**, follow the setup steps, then launch AudioSplit Studio from the shortcut in the Start menu.

You do not need to clone the repository or install Python or FFmpeg yourself: the installer prepares the required environment. An Internet connection is needed for the initial setup and model downloads. Models are then kept locally. The available version and its installer are listed on the releases page.

The version shown on the releases page matches its installer; features may differ depending on which version you download.

## Features

- **Audio separation:** import MP3, WAV, FLAC, M4A, or OGG files. Choose two stems (vocals and accompaniment), detailed separation (vocals, drums, bass, and other instruments), or the experimental six-stem mode (vocals, drums, bass, guitar, piano, and other instruments).
- **Compute options:** in **Settings**, review downloaded Demucs models, download more with approximate size information, and follow progress in the Dynamic Island. Only installed models are offered for upcoming separations. You can also choose automatic mode, a compatible NVIDIA GPU, or the CPU. Six-stem separation is experimental; guitar and piano may contain bleed from other instruments.
- **Multitrack mixing:** adjust volume, pan, mute, and Solo; add effects and automate settings over time.
- **Music tools:** analyze BPM and key, adjust tempo, transpose an individual track, and shape an 8D spatial path—best heard with headphones.
- **Refinement and smoothing:** rerun HTDemucs FT on the original source, compare before/after versions per stem, and choose recommended quality (adapted to CPU/GPU) or maximum quality (slower). Results vary by track. Smoothing remains reversible with intensity, clarity, and transient controls.
- **Local projects:** organize projects in folders, find them with search, automatically save your mix, and import or export a complete project archive.
- **Editing and export:** undo or redo changes, use customizable keyboard shortcuts (adjustable levels: R from 0 to 100%, V from 100 to 200%, between two positions), and export a 16-bit PCM stereo WAV.

## Files and privacy

AudioSplit Studio processes songs on your computer and does not send them to a cloud service. Projects and audio files stay on your PC. You can choose whether to keep or remove local data when uninstalling.

Audio files are limited to **512 MiB** and **15 minutes**. Downloaded models are kept in a local cache for later use.

For help or to report a problem, visit the [project issues](https://github.com/bm31kdev/audio-split/issues). To contribute code, use the [developer guide](README.dev.en.md).
