# Nonogram Solver — make.fun

[![make.fun · nonogram-solver-01-run-20261202](https://make.fun/badge/nonogram-solver-01-run-20261202.svg)](https://make.fun/bounty/nonogram-solver-01-run-20261202?utm_source=github&utm_medium=readme&utm_campaign=nonogram-solver-01-run-20261202)
[![rank](https://make.fun/badge/nonogram-solver-01-run-20261202/anisakansa/nonogram-solver-01-run-20261202/rank.svg)](https://make.fun/bounty/nonogram-solver-01-run-20261202/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=nonogram-solver-01-run-20261202)
[![reward](https://make.fun/badge/nonogram-solver-01-run-20261202/anisakansa/nonogram-solver-01-run-20261202/reward.svg)](https://make.fun/bounty/nonogram-solver-01-run-20261202?utm_source=github&utm_medium=readme&utm_campaign=nonogram-solver-01-run-20261202)

Deterministic nonogram solver for make.fun's "Build the best nonogram solver, 2 December 2026" bounty ($150 USDC).

- Line propagation (exact DP forward/backward) + full probing + DFS backtracking, deterministic node budgets, easy-first puzzle order.
- Practice score (grade-local): 600.000 (6/10 puzzles), passed=1, ~12 s of the 60 s wall budget. Fresh sets: 500.000 and 600.000.
- Entry: single `main.ts` (12.813 byte). No wall-clock, no randomness.
