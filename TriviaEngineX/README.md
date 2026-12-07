# v1.8.0 release candidate

This archive contains the updated source. Read [IMPLEMENTATION_STATUS.md](IMPLEMENTATION_STATUS.md) for the 22-item status, build commands and limitations, and [VERIFICATION.md](VERIFICATION.md) for actual test output. The following legacy README describes the v1.7.1 baseline; some interface and implementation details have changed.

# Xeno's Quiz Engine

Live timed trivia for up to 60 players, with speed scoring, spreadsheet imports and host-only lobby music.

## Version 1.7.1 — anonymous fill bots and bot duo testing

- Players see ordinary nicknames and the same Solo/Duo labels as human entries. Player snapshots omit simulation flags and accuracy targets; host snapshots retain them. Bot IDs use the same format as human IDs. Human-only partner availability still applies, so this is not a guarantee that a player cannot infer an automated opponent.
- In the host lobby, select **Duo Teams** or **Mixed Competitive**, add fill bots and open **Bot team testing**. Choose two bots and **Create duo**, or **Pair all remaining bots**. Use **Split duo** to undo a pair. Odd unpaired bots remain standalone simulated entries, even in Duo Teams. Human pairs are unaffected.
- Each bot duo has one leaderboard entry, one final answer, one score and one rotating captain. The non-captain makes an independent random suggestion. A shared duo target governs the final answer, and can be set in **Fill bot accuracy**. Individual targets remain stored but are inactive while paired, and return when split. Global targets apply to each simulated entry and clear all overrides. Bot-only duos remain excluded from human calibration exports.
- Bot grouping and accuracy changes are host-only and lobby-only. Pairings and shared targets survive a game restart; switching to Classic Solo removes teams.

## Version 1.7 — co-op and fill bot targets

Host a quiz and choose the **Game mode** in the lobby before starting.

| Mode | How players compete |
| --- | --- |
| Classic Solo (default) | Each player taps once to submit and scores individually. |
| Duo Teams | Two human teammates share a final answer, score and streak. |
| Mixed Competitive | Duos and solo players share one leaderboard. Each solo has a virtual mirror that follows every pick and uses zero additional slots. |

On their phones, players can **Find a partner** to match with another waiting player, or choose a teammate, send an invitation and accept it. In Duo Teams the host can also **Pair remaining players**. Mixed players can stay solo. Team rosters lock when the game starts.

During a co-op question, tap an option to share it privately with your teammate. Both players can revise their picks. The captain selects the team's final option and chooses **Lock team answer**. Captaincy alternates by question. If the captain disconnects before locking, the connected teammate takes over. Server time at lock determines speed points. Correctness, points and standings appear on reveal. An unlocked answer earns zero and breaks the team streak. Refreshing the same tab restores the live draft or locked answer.

Open **Fill bot accuracy** in the host lobby. Choose **All simulated entries**, one named solo bot, or a bot duo, enter a whole number from zero to the question count, then choose **Apply target**. For example, a target of 3 gives each selected bot exactly three correct answers across a completed 10-question quiz. Applying to all replaces individual overrides and covers bots added later. Clear a single bot's field to inherit the room setting. Clear the all-bots field for the original random accuracy (about 75% per question). Targets also work when the host reveals a question early.

Fill bots are simulated opponents with their own leaderboard entries. Human teammates pair with other humans. At the podium, **Download match data** exports human picks, revisions, lock times and raw points as JSON before the room restarts. The current scoring multiplier is 1 for every entry. The export excludes fill bots and mirror copies.

## Version 1.6 — sections, bonus rounds and music questions

Version 1.6 introduced the section, bonus and music features below.

### Create a sectioned quiz

1. Open **Quiz Creator**. A new quiz starts with an empty **Section 1**.
2. Rename it and optionally upload a cover. Add questions individually or enter a count (for example, 10) beside **Add questions**.
3. Choose **Add section** for the next topic, or **Add bonus round** for questions worth up to 5,000–10,000 points each.
4. Upload Excel/CSV files with **Import & append**. Existing questions are kept. You can select multiple files and import further batches later. All worksheets are read in order.
5. On a question, add its image, answer choices, timer and optional audio clip. Save the quiz. Saved custom cards have an **Edit quiz** action.

Imports without a `Section` column append to the selected section. A `Section` / `Section Name` / `Round` column assigns rows to matching named sections or creates new ones. The included Excel template also supports `Round Type` (`Standard` or `Bonus`), `Points`, `Section Cover URL`, `Audio URL`, `Audio Start`, `Audio End` and `Audio Loop`. Blank question rows are skipped.

Sections can be reordered. Removing a section moves its questions to another section rather than deleting them. Existing flat quizzes still work. The game shows a section cover/introduction before the first question of each section; the host chooses **Start [section name]**. Empty sections remain editable but are skipped during play.

### Bonus scoring

A bonus round defaults to 7,500 maximum points per question. Set its default or individual question maximums between 5,000 and 10,000. Speed and correctness still determine the award; streak bonuses are included within the chosen maximum, so a 10,000-point bonus question cannot award more than 10,000. Changing a section default updates its questions.

### Question audio

Upload an MP3, M4A, WAV, AAC, OGG, FLAC or WebM file up to 20 MB, or use a direct HTTP/HTTPS audio-file URL. Choose optional clip start/end times and looping, and preview the clip before saving. Short MP3 clips are recommended.

Uploaded clips are saved as Blobs on the host's device and played directly from there. They are not uploaded to the game server, expanded into base64, or sent to phones. Use the host's speakers or stream for the audience. Direct audio URLs are fetched by the host only. The live controls say **Audio clue** and hide the filename to avoid giving away song answers. Playback stops on reveal, leaving the question, or reaching its deadline, including during a connection drop. A browser may require a **Play clip** tap.

Refresh recovery reloads the saved clip from the same browser. If the clip is absent on that device, the host can choose it again using **Choose clip on this device**. Local audio is not included in the room's server state; moving hosting to another device requires its own saved quiz/audio files. A failed browser save is shown instead of silently discarding an attachment.

### Low-memory devices and poor connections

- Lite mode activates when the browser reports 1–2 GB of RAM, two or fewer CPU cores, data saving, or a 2G/3G connection. It disables decorative CSS animations and confetti and removes backdrop blur from the header and dialogs. Numeric countdowns continue; the animated countdown bar is hidden in lite mode.
- Direct player joins do not download the editor, spreadsheet engine, question audio, home banner or optional web fonts. Only the current question and section metadata reach a phone; future questions and covers remain out of its payload.
- Uploaded covers are static, up to 960 pixels on the longest side. Photos use the existing 1280-pixel resize path. Covers/images travel as cached HTTP files, not socket payloads. External images and animated question GIFs retain their original file sizes.
- The editor mounts one question form and at most 50 question-list rows per page. Spreadsheet parsing runs in a temporary worker, processes one file at a time and terminates afterwards. No new runtime dependencies were added.
- Production checks enforce maximum gzip budgets of 95 KiB for initial JavaScript, 14 KiB for initial CSS and 110 KiB combined. These are app startup assets, not the total weight of user images, optional host fonts or a home-page banner.

Physical 1–2 GB phone testing is still needed; these measures do not guarantee identical performance on every browser, device or network. Keep uploaded clues small and use short local clips for weak connections.

### Updating your local Windows copy

Stop the old server with **Ctrl+C**, replace the project files from this ZIP, and retain your working `node_modules` directory. Dependencies have not changed. Open the updated **TriviaEngineX** folder, then run:

```powershell
npm run dev -- --port 3001
```

Open `http://localhost:3001` and check for **v1.7.1** in the header. This avoids an older copy already listening on port 3000. For production testing, use `npm run build` followed by `npm start -- --port 3001`.

## Previous release: version 1.5 — appearance and performance

The original blue/purple interface is restored across the home page, lobby, questions, rankings, results and editor. Xeno's branding and host-only music remain. The charcoal/lime redesign and animated home showcase are no longer mounted. The previously requested Refracted Text source remains available in the project, unchanged, for future use.

- Photo attachments are prepared at a maximum of 1280 pixels on the longest side, with JPEG/WebP quality 0.8. Transparency is preserved where supported; animated GIFs remain animated and must be under 8 MB.
- Hosting uploads embedded question images over HTTP first, with at most three concurrent transfers. The room-creation message and game updates contain short image URLs. Images use temporary files, immutable caching, content-based deduplication and a 128 MB server storage budget. Each prepared image must be under 8 MB.
- Saved quizzes keep their image data on the host's device, so they can be hosted again after a server restart. Custom collections use IndexedDB, read older localStorage saves, and show an error if saving fails. Existing small collections can still use localStorage if IndexedDB is unavailable.
- Question deadlines are controlled by the server. Phone/host countdowns use a synchronised server clock anchored to monotonic browser time, rather than the device's wall clock. Host screens no longer automatically reveal based on their own clock.
- Countdown updates are isolated from question/answer rendering. Hidden pages stop their local countdown work, then resynchronise when visible. Reveal-to-leaderboard callbacks no longer reset the countdown during joins or reconnects.
- Answer acknowledgements stay immediate; host answer-counter updates are grouped over 50 ms. Players receive no crowd-counter traffic.
- The player entry screen skips the saved quiz collection. Gameplay is warmed while joining/waiting; player summaries and spreadsheet support load when needed.
- Mobile navigation, avatar-grid fit, input sizing, touch access to kick controls and reduced-motion behavior are improved within the original visual theme. Confetti stops on unmount or when hidden.
- Builds remove old generated assets before compiling. The unused 1 MB JPEG has been removed.

See `VERIFICATION.md` for measured results and validation limits.

## Run on Windows / VS Code

Install Node.js 24, extract the ZIP, and open the extracted project folder in VS Code:

```sh
npm ci --include=dev
npm run dev
```

Open `http://localhost:3000`. Phones on the same Wi-Fi can use the host computer's LAN address and port 3000.

For production:

```sh
npm run build
npm start
```

The ZIP contains the matching `dist/`, bundled `server.js`, source and npm lockfile. No API key is required.

## Your lobby song

1. Host a quiz and open its lobby.
2. Choose **Upload song** in **Lobby music**.
3. The song loops on the host's device; tap the play control if the browser requires it.
4. Only the host sees or controls the music. Use the host's speakers or stream audio for the room.
5. Music stops when trivia starts or you leave the lobby.

MP3 is recommended; the existing 20 MB audio limit remains. Song files and active room assets belong to the running server and are removed after expiry/restart. Player messages contain no song details.

## Update your existing Render service

Replace the extracted project contents in your existing GitHub repository. Include `src`, `scripts`, `server.ts`, `package.json`, `package-lock.json`, `vite.config.ts`, `index.html` and the other configuration files. Do not upload `node_modules` or the ZIP itself. Remove an old `bun.lock` if present; this project uses npm.

| Setting | Value |
| --- | --- |
| Service type | Node Web Service |
| Build command | `npm ci --include=dev && npm run build` |
| Start command | `npm start` |
| Node version | `24` |
| Environment | `NODE_ENV=production` |
| Health check | `/api/health` |
| Instances | `1` |

Redeploy after updating the repository. The app uses Render's `PORT` automatically. This ZIP does not update the live service itself.

Active games, session tokens, music and uploaded image files belong to one running server. Restarting/redeploying resets rooms; saved custom quizzes remain on the host's device and re-upload their images when hosted again. Brief disconnections and same-tab refresh can recover while the original room/server still exist. Multiple instances require shared storage and pub/sub. Hosting cold starts are outside these app optimisations.

Server-clock synchronisation improves countdown accuracy but cannot remove asymmetric network delay. Speed scores still use server arrival time; client-reported timestamps do not control points.

## Verify

```sh
npm run typecheck
npm test
npm run check:budgets
```

The production integration suite covers 60-player bursts, scoring, stale/duplicate answers, session recovery, host-only music, server deadlines, image transfers/caching, ten large PNG fixtures, clock synchronisation and compressed asset serving. Test images and audio are generated during testing and are not bundled as event content.
