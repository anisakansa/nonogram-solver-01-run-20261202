// Nonogram solver, written from scratch for nonogram-solver-01-run-20261202.
// Technique: exact line solving by forward/backward DP over block placements,
// propagation to a fixed point, full probing (every unknown cell tried both
// ways; a contradicting value is ruled out, cells both trials agree on are
// forced), and depth-first branching on the first unknown cell of the most
// constrained line. Fully deterministic: every budget is a count of line
// solves, never the clock; no randomness, no wall-clock reads.
// Reads puzzles from MAKEFUN_INPUT_DIR, writes solution.txt per instance to
// MAKEFUN_OUTPUT_DIR (never a relative output/ path: /bot is read-only).
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const UNKNOWN = 0;
const FILLED = 1;
const EMPTY = 2;

// Scratch buffers for one line solve, reused to avoid allocation churn.
// Sized for the largest lines in this competition (70 cells, <= 35 blocks).
function makeLineScratch(maxL, maxK) {
  return {
    fwd: new Uint8Array((maxK + 1) * (maxL + 1)),
    bwd: new Uint8Array((maxK + 1) * (maxL + 2)),
    fb: new Int16Array(maxL + 1),
    eb: new Int16Array(maxL + 1),
    canE: new Uint8Array(maxL),
    diff: new Int32Array(maxL + 1),
  };
}

// Solve one line exactly: `line` (UNKNOWN/FILLED/EMPTY) against `clue`.
// Writes every cell all consistent placements agree on into `out` (cells the
// placements disagree on stay UNKNOWN). Returns false on contradiction.
function solveLine(line, clue, out, S) {
  const L = line.length;
  const k = clue.length;
  const { fwd, bwd, fb, eb, canE, diff } = S;
  for (let i = 0; i < L; i++) {
    fb[i + 1] = fb[i] + (line[i] === FILLED ? 1 : 0);
    eb[i + 1] = eb[i] + (line[i] === EMPTY ? 1 : 0);
  }
  const noF = (a, b) => fb[b] - fb[a] === 0;
  const noE = (a, b) => eb[b] - eb[a] === 0;
  const W1 = L + 1;
  for (let i = 0; i <= L; i++) fwd[i] = noF(0, i) ? 1 : 0;
  for (let j = 1; j <= k; j++) {
    const len = clue[j - 1];
    const base = j * W1;
    const prev = (j - 1) * W1;
    fwd[base] = 0;
    for (let i = 1; i <= L; i++) {
      let ok = 0;
      if (fwd[base + i - 1] && line[i - 1] !== FILLED) ok = 1;
      else {
        const s = i - len;
        if (s >= 0 && noE(s, i)) {
          if (j === 1) ok = fwd[s] ? 1 : 0;
          else if (s >= 1 && line[s - 1] !== FILLED && fwd[prev + s - 1]) ok = 1;
        }
      }
      fwd[base + i] = ok;
    }
  }
  if (!fwd[k * W1 + L]) return false;
  const W2 = L + 2;
  for (let i = 0; i <= L; i++) bwd[k * W2 + i] = noF(i, L) ? 1 : 0;
  for (let j = 0; j < k; j++) bwd[j * W2 + L] = 0; // no block fits in an empty suffix (scratch is reused)
  for (let j = k - 1; j >= 0; j--) {
    const len = clue[j];
    for (let i = L - 1; i >= 0; i--) {
      let ok = 0;
      if (line[i] !== FILLED && bwd[j * W2 + i + 1]) ok = 1;
      else {
        const e = i + len;
        if (e <= L && noE(i, e)) {
          if (j === k - 1) ok = bwd[k * W2 + e] ? 1 : 0;
          else if (e < L && line[e] !== FILLED && bwd[(j + 1) * W2 + e + 1]) ok = 1;
        }
      }
      bwd[j * W2 + i] = ok;
    }
  }
  canE.fill(0);
  for (let c = 0; c < L; c++) {
    if (line[c] === FILLED) continue;
    for (let j = 0; j <= k; j++) {
      if (fwd[j * W1 + c] && bwd[j * W2 + c + 1]) { canE[c] = 1; break; }
    }
  }
  diff.fill(0);
  for (let j = 0; j < k; j++) {
    const len = clue[j];
    for (let s = 0; s + len <= L; s++) {
      if (!noE(s, s + len)) continue;
      let left;
      if (j === 0) left = fwd[s] ? 1 : 0;
      else left = s >= 1 && line[s - 1] !== FILLED && fwd[j * W1 + s - 1] ? 1 : 0;
      if (!left) continue;
      const e = s + len;
      let right;
      if (j === k - 1) right = bwd[k * W2 + e] ? 1 : 0;
      else right = e < L && line[e] !== FILLED && bwd[(j + 1) * W2 + e + 1] ? 1 : 0;
      if (!right) continue;
      diff[s]++;
      diff[e]--;
    }
  }
  let run = 0;
  for (let c = 0; c < L; c++) {
    run += diff[c];
    if (line[c] === FILLED) { out[c] = FILLED; continue; }
    const f = run > 0;
    const e = canE[c] === 1;
    if (!f && !e) return false;
    out[c] = f ? (e ? UNKNOWN : FILLED) : EMPTY;
  }
  return true;
}

function lineClueOf(cells) {
  const out = [];
  let run = 0;
  for (const c of cells) {
    if (c === FILLED) run++;
    else if (run > 0) { out.push(run); run = 0; }
  }
  if (run > 0) out.push(run);
  return out;
}

function sameClue(a, b) {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

class Solver {
  constructor(puzzle, budget, global) {
    this.W = puzzle.width;
    this.H = puzzle.height;
    this.rows = puzzle.rows;
    this.cols = puzzle.cols;
    this.grid = new Int8Array(this.W * this.H);
    this.budget = budget;
    this.global = global; // {work, cap}
    this.work = 0;
    this.ls = makeLineScratch(80, 45);
    this.rowBuf = new Int8Array(this.W);
    this.rowOut = new Int8Array(this.W);
    this.colBuf = new Int8Array(this.H);
    this.colOut = new Int8Array(this.H);
    this.rowDirty = new Uint8Array(this.H);
    this.colDirty = new Uint8Array(this.W);
    this.seedR = new Uint8Array(this.H);
    this.seedC = new Uint8Array(this.W);
  }

  // Propagate grid `g` to a fixed point. seedR/seedC (or null = all lines dirty)
  // name the lines that changed since the last propagation.
  // 'solved' | 'stuck' | 'contradiction' | 'budget'.
  propagate(g, seedR, seedC) {
    const { W, H } = this;
    if (seedR) this.rowDirty.set(seedR); else this.rowDirty.fill(1);
    if (seedC) this.colDirty.set(seedC); else this.colDirty.fill(1);
    for (let changed = true; changed; ) {
      changed = false;
      for (let y = 0; y < H; y++) {
        if (!this.rowDirty[y]) continue;
        this.rowDirty[y] = 0;
        let unknown = 0;
        for (let x = 0; x < W; x++) {
          this.rowBuf[x] = g[y * W + x];
          if (this.rowBuf[x] === UNKNOWN) unknown++;
        }
        if (unknown === 0) continue;
        if (++this.work > this.budget || ++this.global.work > this.global.cap) return 'budget';
        if (!solveLine(this.rowBuf, this.rows[y], this.rowOut, this.ls)) return 'contradiction';
        for (let x = 0; x < W; x++) {
          if (this.rowOut[x] !== this.rowBuf[x]) {
            g[y * W + x] = this.rowOut[x];
            this.colDirty[x] = 1;
            changed = true;
          }
        }
      }
      for (let x = 0; x < W; x++) {
        if (!this.colDirty[x]) continue;
        this.colDirty[x] = 0;
        let unknown = 0;
        for (let y = 0; y < H; y++) {
          this.colBuf[y] = g[y * W + x];
          if (this.colBuf[y] === UNKNOWN) unknown++;
        }
        if (unknown === 0) continue;
        if (++this.work > this.budget || ++this.global.work > this.global.cap) return 'budget';
        if (!solveLine(this.colBuf, this.cols[x], this.colOut, this.ls)) return 'contradiction';
        for (let y = 0; y < H; y++) {
          if (this.colOut[y] !== this.colBuf[y]) {
            g[y * W + x] = this.colOut[y];
            this.rowDirty[y] = 1;
            changed = true;
          }
        }
      }
    }
    for (let i = 0; i < g.length; i++) if (g[i] === UNKNOWN) return 'stuck';
    return this.verify(g) ? 'solved' : 'contradiction';
  }

  verify(g) {
    const { W, H } = this;
    for (let y = 0; y < H; y++) {
      if (!sameClue(lineClueOf(g.subarray(y * W, (y + 1) * W)), this.rows[y])) return false;
    }
    for (let x = 0; x < W; x++) {
      const col = new Array(H);
      for (let y = 0; y < H; y++) col[y] = g[y * W + x];
      if (!sameClue(lineClueOf(col), this.cols[x])) return false;
    }
    return true;
  }

  // Full probing on this.grid: line solving, then every unknown cell tried
  // filled and empty; a contradicting value is ruled out, cells both trials
  // agree on are forced; repeats until a full pass moves nothing.
  probe() {
    const { W } = this;
    let st = this.propagate(this.grid, null, null);
    if (st !== 'stuck') return st;
    const grid = this.grid;
    for (let moved = true; moved; ) {
      moved = false;
      for (let cell = 0; cell < grid.length; cell++) {
        if (grid[cell] !== UNKNOWN) continue;
        const y = (cell / W) | 0;
        const x = cell % W;
        this.seedR.fill(0); this.seedR[y] = 1;
        this.seedC.fill(0); this.seedC[x] = 1;
        const gF = grid.slice();
        gF[cell] = FILLED;
        const stF = this.propagate(gF, this.seedR, this.seedC);
        if (stF === 'solved') { this.grid = gF; return 'solved'; }
        if (stF === 'budget') return 'budget';
        const gE = grid.slice();
        gE[cell] = EMPTY;
        const stE = this.propagate(gE, this.seedR, this.seedC);
        if (stE === 'budget') return 'budget';
        if (stE === 'solved' && stF === 'contradiction') { this.grid = gE; return 'solved'; }
        if (stF === 'contradiction' && stE === 'contradiction') return 'contradiction';
        let changed = false;
        if (stF === 'contradiction') { grid.set(gE); changed = true; }
        else if (stE === 'contradiction') { grid.set(gF); changed = true; }
        else {
          for (let i = 0; i < grid.length; i++) {
            if (grid[i] === UNKNOWN && gF[i] !== UNKNOWN && gF[i] === gE[i]) {
              grid[i] = gF[i];
              changed = true;
            }
          }
          if (changed) {
            const st3 = this.propagate(grid, null, null);
            if (st3 !== 'stuck') return st3;
          }
        }
        if (changed) moved = true;
      }
    }
    return 'stuck';
  }

  // First unknown cell of the line (row or column) with the fewest unknowns.
  branchCell() {
    const { W, H, grid } = this;
    let best = -1;
    let bestN = Infinity;
    for (let y = 0; y < H; y++) {
      let n = 0;
      let first = -1;
      for (let x = 0; x < W; x++) if (grid[y * W + x] === UNKNOWN) {
        n++;
        if (first < 0) first = y * W + x;
      }
      if (n > 0 && n < bestN) { bestN = n; best = first; }
    }
    for (let x = 0; x < W; x++) {
      let n = 0;
      let first = -1;
      for (let y = 0; y < H; y++) if (grid[y * W + x] === UNKNOWN) {
        n++;
        if (first < 0) first = y * W + x;
      }
      if (n > 0 && n < bestN) { bestN = n; best = first; }
    }
    return best;
  }

  // Depth-first search. Returns a solved grid, or null.
  dfs() {
    const st = this.probe();
    if (st === 'solved') return this.grid;
    if (st !== 'stuck') return null;
    const cell = this.branchCell();
    if (cell < 0) return null;
    for (const v of [FILLED, EMPTY]) {
      if (this.work > this.budget || this.global.work > this.global.cap) return null;
      const saved = this.grid;
      const g = saved.slice();
      g[cell] = v;
      this.grid = g;
      const r = this.dfs();
      if (r) return r;
      this.grid = saved;
    }
    return null;
  }
}

function parsePuzzle(text) {
  const lines = text.split('\n').filter((l) => l.length > 0);
  const [width, height] = lines[0].split(' ').map(Number);
  const clue = (l) => (l.trim() === '0' ? [] : l.trim().split(' ').map(Number));
  return {
    width,
    height,
    rows: lines.slice(1, 1 + height).map(clue),
    cols: lines.slice(1 + height, 1 + height + width).map(clue),
  };
}

// Per-puzzle line-solve budget by size (deterministic work counts, not time).
// Small/medium puzzles solve fast when they solve; the 60-70 tier has never
// solved in 12 tries across 3 sets, so it gets a small budget to keep the
// whole run well inside the 60 s wall on a slower grader.
function puzzleBudget(cells) {
  if (cells <= 900) return 20000;
  if (cells <= 2600) return 120000;
  return 60000;
}

const I = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const O = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
const ids = readdirSync(I).sort();
const puzzles = ids.map((id) => ({
  id,
  puzzle: parsePuzzle(readFileSync(join(I, id, 'puzzle.txt'), 'utf8')),
}));
// Easy first: smallest puzzles secure their points before the global budget runs out.
puzzles.sort((a, b) => a.puzzle.width * a.puzzle.height - b.puzzle.width * b.puzzle.height);
const global = { work: 0, cap: 500000 };
for (const { id, puzzle } of puzzles) {
  const cells = puzzle.width * puzzle.height;
  const solver = new Solver(puzzle, puzzleBudget(cells), global);
  let solved = null;
  if (global.work <= global.cap) solved = solver.dfs();
  const grid = solved ?? solver.grid;
  const rows = [];
  for (let y = 0; y < puzzle.height; y++) {
    let line = '';
    for (let x = 0; x < puzzle.width; x++) line += grid[y * puzzle.width + x] === FILLED ? '#' : '.';
    rows.push(line);
  }
  mkdirSync(join(O, id), { recursive: true });
  writeFileSync(join(O, id, 'solution.txt'), rows.join('\n') + '\n');
}
