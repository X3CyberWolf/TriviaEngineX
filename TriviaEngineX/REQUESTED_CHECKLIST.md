```
# Trivia EngineX implementation checklist

22 proposals from the v1.7.1 review. Each checkbox includes the change and a way to verify it. [Reviewed build](https://chatgpt.com/library?file_id=libfile_f62451bc896c8191bd8b55124a88ff49&account_id=personal)

**Recommended first fixes** are item 1, missed-round streaks, and item 15, spreadsheet answer keys. Both can change a winner. Item 14, Tournament Series, is the recommended major feature for multi-quiz events.

## Scoring and player feedback

- [ ] **1. Reset streaks on missed rounds.** Reset the streak when a player or team finishes a scored question without submitting. Record the miss against the original question number in Classic Solo, Duo Teams and Mixed Competitive.

  **Verify** — Play four standard 1,000-point questions with a 10-second timer. Answer Q1 and Q2 correctly, miss Q3, then answer Q4 correctly in five seconds. Each mode should award 750 points on Q4 and show Q3 as missed in the recap.

- [ ] **2. Confirm that a solo answer reached the server.** Keep the single tap in Classic Solo. Show “Sending…” immediately and “Answer locked” when the server confirms the answer. Use the server’s recorded result if the round ends or the phone reconnects first.

  **Verify** — Delay the receipt and reconnect the phone. A recorded answer should appear exactly once. If the round closes without a recorded answer, the phone should show “No answer received.”

- [ ] **3. Reveal the answer on every phone.** Show the player’s submitted choice or team’s final locked choice, the correct answer, and the author’s explanation when available. Give missed questions their own outcome.

  **Verify** — Try a correct answer, a wrong answer and a timeout. In each case the player can identify the correct answer from the phone alone and see what happened to their submission.

- [ ] **4. Explain points and streaks.** Break the award into correctness, speed and streak points. Label a run as “3 correct in a row” and show the amount actually awarded, including any bonus-round cap.

  **Verify** — With two prior correct answers, a correct answer halfway through a standard 10-second, 1,000-point question should show 500 for correctness + 250 for speed + 75 for streak = 825 points.

- [ ] **5. Handle inactive entrants and explain ties.** List entrants with zero submissions separately from active competitors. Show “No timed answers” for them and explain the tie-break used for active competitors.

  **Verify** — Compare an entrant who skipped everything with one who attempted an answer and earned zero points. The inactive entrant has a separate listing and receives no speed comparison. The active tie-break rule is visible.

## Joining and duo play

- [ ] **6. Simplify entry with a room code or QR code.** Use the label “Room code” and a valid six-character example such as `7KM4QX`. Focus the nickname field when a QR code or direct link has already filled in the code.

  **Verify** — Join once by typing a generated code and once by scanning the QR code. On the QR path, the first keystroke should go into the nickname field.

- [ ] **7. Identify the seat blocking a Duo lobby.** Name the disconnected or unpaired entrant who is preventing the start. Show when a seat is waiting for reconnection and give the host a “Release seat” action there.

  **Verify** — Pair two connected players, then disconnect a third unpaired player. The host should see the third player’s name and be able to start with the existing duo after releasing that seat.

- [ ] **8. Keep the captain’s controls within reach.** Show the current captain beside the timer, mark the teammate’s choice on the relevant answer, and keep a button such as “Lock Jupiter for team” visible on the captain’s phone.

  **Verify** — Play consecutive rounds on a small phone, including an image question. Captaincy should visibly rotate, both teammates should see each other’s picks, and the captain should be able to lock without scrolling away from the answers.

- [ ] **9. Make duo selections respond immediately.** Highlight each local tap at once. Let the captain request a lock on the latest pick while its acknowledgement is pending. The server validates the captain, question, final choice and deadline, and records the scoring time.

  **Verify** — Delay the pick acknowledgement, change the selection, then press Lock. Both teammates should receive the same final choice once, with the server’s lock time.

- [ ] **10. Add a private duo recap.** Show how often the teammates agreed and which suggestions became the final answer. Use the recorded sequence of picks, revisions and locks to describe specific rounds.

  **Verify** — Have one teammate pick Jupiter and the captain switch to it before locking. Both teammates should see that sequence in their private recap.

## Hosting and live events

- [ ] **11. Add an audience display for projection.** Give the audience the join code, QR code, question, reveal and standings. Keep bot counts, bot labels, pairing, accuracy targets and moderation on the host’s control screen.

  **Verify** — Project the audience display and change a bot duo’s accuracy on the host screen. Audience members should see neutral competitor names throughout the game.

- [ ] **12. Offer a Rapid Fire preset.** Shorten the delay after everyone has locked. Give the host a shorter reveal, such as two seconds, periodic standings, such as every third question, and a pause for explanations.

  **Verify** — Run a four-question game with those example settings. Check the shorter reveal, the standings after Q3, the final standings after Q4, and the host’s pause and resume.

- [ ] **13. Let the host void a question.** Give the host a separate action for a faulty clue or incorrect answer key. Remove that round’s scoring effects for all entrants, restore the previous scores and streaks, and show the reason on players’ phones.

  **Verify** — Void a scored round in which some entrants extended their streaks and others lost them. Each entrant’s score and streak should match the end of the preceding round.

- [ ] **14. Run a Tournament Series.** Keep the same room code, competitors and teams across different quizzes. Show each quiz’s standings and the overall table. Offer placement-based series points for quizzes of different lengths and a final CSV export.

  **Verify** — Play two different-length quizzes in the same room. Check that teams carry over, each match result is available, and the CSV agrees with the final series standings.

## Quiz creation and portability

- [ ] **15. Validate imported answer keys.** Show the sheet, row and unresolved value when a spreadsheet key is missing or fails to match an option. Let the creator select the intended answer in the import preview before hosting.

  **Verify** — Import a question with Rome as option A, Paris as option B and `Pariss` as its answer key. The preview should flag the row, let the creator choose Paris, and then score B as correct.

- [ ] **16. Store and load custom quizzes individually.** Give each custom quiz its own saved record. Load titles and question counts for browsing, then fetch questions and media for the selected quiz. Carry existing saved collections into the new layout.

  **Verify** — Open an existing collection containing multiple quizzes and uploaded audio. Edit one title, reload, and verify that only the edited quiz needed saving and the other quiz still plays its media.

- [ ] **17. Make every quiz searchable in Host Arena.** Replace the three-quiz picker with a searchable view of the full collection. Let the host launch a matching quiz directly from the results.

  **Verify** — With at least five quizzes saved, search for the fifth by title and launch it from Host Arena.

- [ ] **18. Export and import portable quiz packs.** Bundle the quiz, sections, questions, answer keys, pictures and uploaded audio into one file. Preserve section order, timers and clip settings for rehearsal on another device.

  **Verify** — Export a quiz containing a picture and a local audio clip. Import it into a fresh browser on the venue laptop, then rehearse both clues and verify the scoring key.

## Performance and verification

- [ ] **19. Send smaller updates during a round.** Send full room state on join and reconnect. During normal play send the question, timing and other fields that changed. Keep team picks scoped to their teammates.

  **Verify** — Compare the compact updates with a full-state run in a 60-player Mixed room. Verify identical questions, locks, scores and standings, including after reconnect. Record the bytes sent per phone.

- [ ] **20. Give image questions a shared start time.** Use a short, bounded “Get ready” phase to load phone-sized clues. Open answers for everyone at one server-defined time. Set a maximum wait so a stalled download cannot hold up the room.

  **Verify** — Throttle one phone and stall another image request. Check that the round opens within the limit and that all phones use the same scoring window.

- [ ] **21. Precompute section information for large quizzes.** Calculate playable sections, counts, point ranges and question positions when the room is created. Reuse those results for the host and player updates.

  **Verify** — Use 2,000 questions across 200 sections. Check section labels, counts and ranges while moving between sections, and verify that normal updates use the precomputed data.

- [ ] **22. Benchmark 60 independent player connections.** Measure tap-to-server-confirmation time with 60 independent clients and include a budget Android phone on Wi-Fi and mobile data. Record the 95th percentile, the time within which 95% of taps receive confirmation.

  **Verify** — Compare equivalent runs before and after the changes. Report the 95th percentile by network, the number of missed or duplicate confirmations, and the message sizes as a separate measurement.
```