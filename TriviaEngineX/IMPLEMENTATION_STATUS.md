# TriviaEngineX v1.8.0 — release candidate

Baseline: the supplied TriviaEngineX v1.7.1 source archive. The 22-item checklist is copied into this archive as `REQUESTED_CHECKLIST.md`. This is an edited **source release candidate**, not a production-verified binary or a deployed site. No chat functionality has been added. The GitHub repository and deployed server have not been changed.

## Checklist coverage

| Item | Source change | Verification status |
|---|---|---|
| 1 | Server scores missed rounds as missed audit records without incrementing timed-answer count; streak reset in all modes. | Targeted scoring tests pass for Classic, paired Duo and Mixed. |
| 2 | Sending/locked/missed states, server receipt and reconnect reconciliation. | Browser delayed-receipt/reconnect test pending. |
| 3 | Phone reveal shows recorded choice, correct choice, author explanation and missed outcome. | UI source changed; browser test pending. |
| 4 | Server breakdown includes correctness, speed, streak and bonus cap; visible consecutive-correct label. | Exact 825-point and cap tests pass. UI test pending. |
| 5 | Active entries ranked before inactive; inactive entries excluded from podium places and speed comparison. Tie rule displayed. | Active-zero vs inactive-zero test passes. UI test pending. |
| 6 | Room-code label and example; nickname focus for a prefilled code. | QR and keyboard test pending. |
| 7 | Duo lobby identifies blocking names and reconnecting seats; explicit Release seat action. | Named-blocker unit test passes; end-to-end release test pending. |
| 8 | Captain label, teammate markers and sticky lock action. | Existing captain rotation test passes; small-phone test pending. |
| 9 | Optimistic local selections; captain lock atomically records the submitted option, subject to server checks and deadline. | Existing lock-once test passes; delayed-ack browser test pending. |
| 10 | Private duo history shows recorded pick sequences, final choice and agreement at final lock. Sequence retained up to 100 picks per person per round. | UI and two-phone privacy tests pending. Missed rounds are identified but do not include a detailed pick sequence. |
| 11 | Separate read-only audience URL with join QR, question, reveal, standings and neutral names; no host token or bot controls. | Existing bot metadata privacy test passes; projection test pending. |
| 12 | Rapid Fire preset: 150 ms all-answered delay, 2 s reveal, manual standings every third question, final podium, pause/resume for explanations. | Four-question live flow pending. |
| 13 | Host void with reason restores previous scores, streaks, counters and history; calibration excludes voided round. | Targeted rollback test passes; phone and team integration tests pending. |
| 14 | Same-room next quiz, retained roster/team IDs, match tables, cumulative placement points and CSV. | Two-quiz live test pending. Series data is in memory for the lifetime of the room, not durable across server restarts. |
| 15 | Missing/unmatched spreadsheet answer keys are unresolved, with sheet/row/value and correction preview. Saving unresolved keys is blocked. | Typo and correction tests pass; actual XLSX import/browser test pending. |
| 16 | IndexedDB schema v2: per-quiz record, metadata store, lazy question/media fetch, legacy migration and individual saves. | Module type-check passes; browser migration, Blob/audio and quota tests pending. |
| 17 | Search all quizzes in Host Arena by title/category, including metadata-only records. | Browser search/launch test pending. |
| 18 | JSON quiz pack with embedded image data and uploaded audio Blob data; preserves sections and clip settings. | Module type-check passes; fresh-browser import and playback tests pending. Remote images require CORS-accessible fetch or the export reports an error. External audio URLs remain URLs. |
| 19 | Opt-in compact room patch, full initial/reconnect state, unchanged roster omitted and shared per-audience encoding. Existing private team turns remain scoped. | Patch reconstruction and roster omission test passes; 60-client live parity and byte comparison pending. |
| 20 | Fixed 1.5 s image-ready window using one server start timestamp, deadline and bot timer offsets. Early submissions rejected; no stalled download blocks the room. | Throttled-device/stalled-image test pending. Existing images are resized by the existing image pipeline; no new per-device image variant generator. |
| 21 | Cached section counts, ranges and question positions by quiz identity, reused on snapshots. | 2,000-question/200-section test passes. |
| 22 | Repeatable 60-independent-WebSocket-client benchmark runner, with 20 real duos and 20 mixed mirror solos; captures pick/lock confirmation p95, missed/duplicate confirmations, JSON bytes and standings. | **Runner supplied, not executed**; no measured latency or traffic claim. Physical Android Wi-Fi/mobile-data runs still required. |

## Decisions and limits

- Release number: v1.8.0, with release-candidate status until the full release gates pass.
- Series scoring uses descending active-field placement points (N for first through 1 for last); no submission means no placement points. A normal completed match is also the first potential series match. Scores are independent of quiz length. Team IDs are retained across matches; the host can still manage the next lobby.
- Ties retain the existing score-first, lower-total-answer-time rule for active competitors. Inactive entrants are unranked. No new proficiency handicap was introduced.
- Compact protocol is negotiated with `ENABLE_COMPACT`; legacy clients continue receiving full room updates. Question state patches are top-level field differences, not a fully event-sourced protocol. Large changed standings can still require a full roster field.
- Question void applies only to the currently scored round before advancing or entering the final podium. It pauses Rapid Fire so the host can explain the fault.
- Portable pack is a versioned JSON file with inline media (maximum input pack size 150 MB); external resources that cannot be fetched are not silently treated as portable.
- Project dependencies could not be installed in this environment. `npm ci --offline` failed because `yargs-parser` was not cached; a normal `npm ci` attempt failed with npm's 'Exit handler never called' error. No browser bundle, production server or physical network performance result was generated. The stale v1.7.1 `server.js` bundle was intentionally removed; rebuild it from the edited `server.ts`.

## How to build and verify locally

Use the Node version specified in `.node-version` (Node 24 recommended for this project's dependency lockfile), in the extracted source directory:

```sh
npm ci
npm run typecheck
npm test
npm run build
npm start
```

The production build generates `dist/` and `server.js`. To deploy to Render, keep the existing configured build and start commands. Run through every verification step in `REQUESTED_CHECKLIST.md`, including a clean-browser storage migration using a copy of your existing quizzes. Do not overwrite your live repository/deployment or delete your existing saved quizzes before backup and validation.

## Repeatable benchmark

Start v1.7.1 and v1.8.0 on different ports with identical settings. From the v1.8.0 source directory (Node 22.12+), run:

```sh
node scripts/benchmark-60.mjs http://localhost:3000 full 4 > baseline-full.json
node scripts/benchmark-60.mjs http://localhost:3001 full 4 > candidate-full.json
node scripts/benchmark-60.mjs http://localhost:3001 compact 4 > candidate-compact.json
```

Run each configuration at least five times on the same hardware/network. Compare `pickP95Ms`, `lockP95Ms`, `missed`, `duplicate`, `bytesPerPhone` and the name-sorted standings. The script disables speed scoring so standings are deterministic despite network differences. This measures application JSON bytes (not TLS/WebSocket framing) and client-side elapsed time to server confirmation, not server execution time alone. It creates a test room rather than reusing production participants.

For the required physical phone test, use a budget Android phone with Chrome remote debugging, on Wi-Fi and mobile data separately. Record the timestamp at each tap and at the corresponding received `ANSWER_ACCEPTED`/`TEAM_TURN` event, measure p95, collect receipt failures and duplicates, and record JSON message lengths. Repeat on equivalent baseline and candidate rounds. Report each network independently; do not label Node runner measurements as Android results.
