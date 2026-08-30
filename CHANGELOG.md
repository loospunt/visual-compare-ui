# Changelog

All notable changes to this project will be documented in this file.

## [v1.2.0] - 2026-08-30

- Added video duration and overall bitrate (Mbps / kbps) display to the dropzone tile header (e.g. `filename.mkv (1h30m)` and `3,900.5 MB (5.8 Mbps)`).
- Improved tile filename, size, and metadata responsiveness and overflow handling.

## [v1.1.0] - 2026-08-28

- Updated default command line arguments to `-W -F`.
- Added automatic cropping calculation and 'Autocrop' toggle (enabled by default) for matching letterboxed/pillarboxed video dimensions.
- Added live binary version detection for `video-compare` and `MediaInfo`.
- Added GitHub version checking against latest releases with "Update Available" alerts.
- Added direct download helper link to official MediaInfo CLI downloads for Windows.

## [v1.0.0] - 2026-05-02

- First Release Candidate.
- Sleek, exquisite dark mode interface with collapsible settings and status dots.
- Asynchronous MediaInfo metadata extraction with background deep scan fallback.
- Advanced track extractions (Video, Audio, Extra) with proper percentages and math.
- Robust Windows execution with output captured to log file and no popped up terminals.
