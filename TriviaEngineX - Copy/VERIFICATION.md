# Xeno's Quiz Engine — version 1.6.0

Prepared 4 November 2026 for the existing Render deployment. The live service and the user's Windows project have not been changed by creating this ZIP.

## Result

`npm run typecheck`, all **17 tests**, the production build and `npm run check:budgets` pass. No new runtime dependency was added. The original blue/purple visual system remains, with **v1.6** beside the app name and `version: 1.6.0` in `/api/health`.

## Feature checks

- Successive 10-question imports append into named sections without deleting earlier questions or media. All worksheets are read, IDs remain unique across batches, blank question rows are skipped, and section order is preserved.
- The downloadable Excel template round-trips section, bonus, cover and audio fields through the real spreadsheet reader.
- A creator fixture with 500 questions renders one question editor and only 50 question-list rows at a time.
- Bonus values normalise into 5,000–10,000 maximum points. The server rejects out-of-range bonus submissions. An end-to-end three-question game verifies a two-question main section followed by a bonus section; a 10,000-point bonus remains capped at 10,000 even with a streak multiplier.
- Section introductions hide the question until the host starts it. Only hosts can advance the intro, cover images use cacheable HTTP URLs, future covers are absent from current snapshots, and a player resumes correctly during a bonus intro.
- Audio attachments remain playable Blobs in the saved host quiz. The network copy strips the file and carries only clip metadata. Player question/reveal snapshots omit audio entirely, and live host controls hide filenames to avoid spoiling music answers. Failed storage cannot silently replace an audio Blob with an empty JSON object.
- A 60-player fixture with 60 audio questions and six sections produces a **14,174-byte** player question snapshot and sends **zero question-audio bytes to phones**. Uploaded question audio stays local to the host and is not uploaded to the server.
- The existing 60-player join/answer burst, capacity, scoring, stale/duplicate protection, host/player recovery, kicked sessions, private summaries, host-only lobby music, upload/range controls, server deadlines and restart coverage pass.
- Ten valid PNG fixtures over 2 MiB each still upload via HTTP; their room-creation message falls from 30,022,243 to 2,553 bytes. Image bytes transfer separately and can be cached; they do not disappear.
- Clock synchronisation, compressed asset serving, immutable asset caching, fresh HTML and production startup coverage pass.

## Low-resource checks

| Check | Measured result / limit |
| --- | --- |
| Initial JavaScript, prepared gzip | 79,014 B; limit 95 KiB |
| Initial CSS, prepared gzip | 10,708 B; limit 14 KiB |
| Combined initial JS + CSS | 89,722 B (87.6 KiB); limit 110 KiB |
| Player gameplay chunk | approximately 14 KB raw; limit 25 KiB |
| Spreadsheet engine | Separate on-demand worker; excluded from player startup |
| Editor question-list DOM | At most 50 rows per page |
| Uploaded question audio on network | 0 bytes; local host Blob playback |
| Host answer counter for 60 answers | 89 B in the local burst |

The startup totals include static JS dependencies and CSS, not optional host fonts, the home banner, user images or the later gameplay chunk. Direct PIN/player sessions never enable the optional web-font link or mount the home banner/editor. Standard host screens may load optional fonts after idle time.

Lite-mode tests activate the reduced-effects profile for simulated 1–2 GB memory, two-core, data-saving and 3G profiles, while a normal eight-core/8 GB/4G profile remains unchanged. The profile disables decorative CSS animation/confetti and header/dialog backdrop blur; its numeric countdown remains accurate while the animated bar is hidden. Unsupported hardware/network APIs cannot provide a memory estimate, so reduced effects are not guaranteed to activate on every low-memory browser.

Spreadsheet files are processed sequentially in a worker with transferred buffers; the worker is terminated afterwards. Uploaded audio is kept as native Blobs, avoiding a 33% base64 expansion and whole-song Web Audio decoding. Uploaded covers are static 960-pixel images; question photos retain the 1280-pixel path. Only the currently displayed question/cover mounts in player views. Existing reconnect backoff/jitter, server deadlines and lightweight targeted updates remain active.

## Limits of verification

This build has not yet been exercised in a physical 1–2 GB phone or the user's Windows browser. The creator DOM test uses React server rendering; it is not a browser/device benchmark. Browser-worker lifecycle, native audio clip playback/autoplay, cover layout and IndexedDB Blob restoration need a browser smoke test after extracting v1.6. No claim is made about guaranteed FPS, peak device RAM, exact load time on a poor connection, or live Render performance.

Uploaded audio plays through the host's speakers/stream. Direct audio URLs require a host network fetch. Local clips must exist on the hosting device; refresh recovery reads the same browser's saved quiz, and a missing local clip has a choose-file fallback. Audio stops on reveal, unmount or the question deadline; that deadline also limits playback while a socket is disconnected. These native playback behaviors were reviewed in code, not verified acoustically on a physical device.

External cover/question URLs and animated question GIFs are not recompressed by the server. Large external assets can still dominate load time. Use small compressed clues and short MP3 clips on weak connections. A 20 MiB audio attachment limit, 2,000-question limit and 200-section limit remain. Empty sections stay editable and are skipped during play. Active rooms and cached image/lobby-audio files still require one running server; redeploying resets rooms, and saved host quizzes remain on the device.
