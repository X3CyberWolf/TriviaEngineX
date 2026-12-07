# v1.8.0 release candidate — verification

The following test results were run against the edited source, using the installed TypeScript compiler to transpile dependency-free tests and Node test runner. These are not the full integration suite.

- TypeScript/TSX syntax transpilation: 60 files, zero errors.
- Targeted module type-check: passed.
- Targeted tests: 13 passed, 0 failed (10 new tests plus 3 pre-existing bot-team tests).
- Benchmark script syntax check: passed.
- Full npm build, browser tests, 60-client benchmark and physical phone tests: not run due to the dependency installation/device limitation described in IMPLEMENTATION_STATUS.md.

## Actual test output

```text
TAP version 13
# Subtest: host can pair chosen bots, bulk pair and split without changing human membership
ok 1 - host can pair chosen bots, bulk pair and split without changing human membership
  ---
  duration_ms: 2.17187
  type: 'test'
  ...
# Subtest: player snapshots omit bot metadata, host snapshots preserve it and labels are neutral
ok 2 - player snapshots omit bot metadata, host snapshots preserve it and labels are neutral
  ---
  duration_ms: 0.813659
  type: 'test'
  ...
# Subtest: simulated duo rotates captain, locks once per round, retains target on restart, and stays out of calibration
ok 3 - simulated duo rotates captain, locks once per round, retains target on restart, and stays out of calibration
  ---
  duration_ms: 0.944522
  type: 'test'
  ...
# Subtest: classic: missed Q3 resets streak and Q4 awards 750
ok 4 - classic: missed Q3 resets streak and Q4 awards 750
  ---
  duration_ms: 1.297983
  type: 'test'
  ...
# Subtest: duo: missed Q3 resets streak and Q4 awards 750
ok 5 - duo: missed Q3 resets streak and Q4 awards 750
  ---
  duration_ms: 1.115894
  type: 'test'
  ...
# Subtest: mixed: missed Q3 resets streak and Q4 awards 750
ok 6 - mixed: missed Q3 resets streak and Q4 awards 750
  ---
  duration_ms: 0.629247
  type: 'test'
  ...
# Subtest: breakdown and bonus cap are exact
ok 7 - breakdown and bonus cap are exact
  ---
  duration_ms: 0.869942
  type: 'test'
  ...
# Subtest: void restores previous score, streak, highest streak and counters for answered and missed entrants
ok 8 - void restores previous score, streak, highest streak and counters for answered and missed entrants
  ---
  duration_ms: 0.35319
  type: 'test'
  ...
# Subtest: inactive zero score does not beat active zero score
ok 9 - inactive zero score does not beat active zero score
  ---
  duration_ms: 0.243509
  type: 'test'
  ...
# Subtest: unresolved spreadsheet answers cannot save; corrected option B is valid
ok 10 - unresolved spreadsheet answers cannot save; corrected option B is valid
  ---
  duration_ms: 1.684803
  type: 'test'
  ...
# Subtest: named disconnected seat blocks duo start
ok 11 - named disconnected seat blocks duo start
  ---
  duration_ms: 0.322485
  type: 'test'
  ...
# Subtest: large quiz section metadata is stable across 200 sections
ok 12 - large quiz section metadata is stable across 200 sections
  ---
  duration_ms: 4.746614
  type: 'test'
  ...
# Subtest: compact patch reconstructs full snapshot, clears old answers and omits unchanged rosters
ok 13 - compact patch reconstructs full snapshot, clears old answers and omits unchanged rosters
  ---
  duration_ms: 0.82748
  type: 'test'
  ...
1..13
# tests 13
# suites 0
# pass 13
# fail 0
# cancelled 0
# skipped 0
# todo 0
# duration_ms 86.598609

```
