"use strict";
/* Clockwork Greenhouse — a shifting hedge maze.
   Walk the terracotta paths, gather 3 brass seeds in each wing, and leave
   through the exit gate while the greenhouse clock swings its brass gates. */

var SHIFT_PERIOD = 18;      // seconds between gate shifts
var WIND_UP = 2.2;          // seconds of gear wind-up before a shift
var LEVELS = [
  { cols: 15, rows: 11, seed: 1201, gates: 6, name: "Wing I — Seedling Rows" },
  { cols: 19, rows: 13, seed: 2407, gates: 8, name: "Wing II — The Fern Court" },
  { cols: 23, rows: 15, seed: 3601, gates: 10, name: "Wing III — The Grand Glasshouse" }
];

var board = document.getElementById("board");
var ctx = board.getContext("2d");
var mini = document.getElementById("minimap");
var mctx = mini.getContext("2d");

var hudLevel = document.getElementById("hud-level");
var hudTime = document.getElementById("hud-time");
var hudSteps = document.getElementById("hud-steps");
var hudSeeds = document.getElementById("hud-seeds");
var hudExit = document.getElementById("hud-exit");
var clockBar = document.getElementById("clock-bar");
var clockFill = document.getElementById("clock-fill");
var clockNote = document.getElementById("clock-note");
var eventLine = document.getElementById("event-line");
var banner = document.getElementById("banner");
var bannerTitle = document.getElementById("banner-title");
var bannerText = document.getElementById("banner-text");
var bannerBtn = document.getElementById("banner-btn");
var titleScreen = document.getElementById("title-screen");
var startBtn = document.getElementById("start-btn");
var soundBtn = document.getElementById("sound-btn");

/* ---------- seeded random ---------- */
function makeRng(seed) {
  var a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    var t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* ---------- sound: tiny WebAudio bleeps, no files ---------- */
var audioCtx = null;
var soundOn = true;
function ensureAudio() {
  if (!audioCtx) {
    var AC = window.AudioContext || window.webkitAudioContext;
    if (AC) audioCtx = new AC();
  }
  if (audioCtx && audioCtx.state === "suspended") audioCtx.resume();
}
function beep(freq, dur, type, gain, when) {
  if (!soundOn || !audioCtx) return;
  var t0 = audioCtx.currentTime + (when || 0);
  var osc = audioCtx.createOscillator();
  var g = audioCtx.createGain();
  osc.type = type || "sine";
  osc.frequency.setValueAtTime(freq, t0);
  g.gain.setValueAtTime(gain || 0.08, t0);
  g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
  osc.connect(g); g.connect(audioCtx.destination);
  osc.start(t0); osc.stop(t0 + dur + 0.02);
}
var stepFlip = false;
function sndStep() { stepFlip = !stepFlip; beep(stepFlip ? 210 : 180, 0.05, "triangle", 0.03); }
function sndBump() { beep(90, 0.09, "square", 0.05); }
function sndSeed() { beep(880, 0.12, "sine", 0.09); beep(1318, 0.18, "sine", 0.08, 0.09); }
function sndGate() { beep(140, 0.22, "square", 0.07); beep(95, 0.3, "triangle", 0.09, 0.05); }
function sndRatchet() { beep(520, 0.03, "square", 0.025); }
function sndLocked() { beep(160, 0.14, "sawtooth", 0.05); beep(130, 0.16, "sawtooth", 0.05, 0.1); }
function sndWin() {
  var notes = [523, 659, 784, 1046, 1318];
  for (var i = 0; i < notes.length; i++) beep(notes[i], 0.22, "triangle", 0.09, i * 0.11);
}

/* ---------- maze generation ---------- */
function generateMaze(cols, rows, rng) {
  var cells = [];
  var x, y;
  for (y = 0; y < rows; y++) {
    var row = [];
    for (x = 0; x < cols; x++) row.push({ x: x, y: y, n: true, e: true, s: true, w: true, seen: false });
    cells.push(row);
  }
  var stack = [cells[0][0]];
  cells[0][0].seen = true;
  var dirs = [
    { dx: 0, dy: -1, wall: "n", opp: "s" },
    { dx: 1, dy: 0, wall: "e", opp: "w" },
    { dx: 0, dy: 1, wall: "s", opp: "n" },
    { dx: -1, dy: 0, wall: "w", opp: "e" }
  ];
  while (stack.length) {
    var cur = stack[stack.length - 1];
    var opts = [];
    for (var i = 0; i < dirs.length; i++) {
      var nx = cur.x + dirs[i].dx, ny = cur.y + dirs[i].dy;
      if (nx >= 0 && ny >= 0 && nx < cols && ny < rows && !cells[ny][nx].seen) opts.push(dirs[i]);
    }
    if (!opts.length) { stack.pop(); continue; }
    var d = opts[Math.floor(rng() * opts.length)];
    var nxt = cells[cur.y + d.dy][cur.x + d.dx];
    cur[d.wall] = false;
    nxt[d.opp] = false;
    nxt.seen = true;
    stack.push(nxt);
  }
  return cells;
}

function key(x, y) { return x + "," + y; }

/* Gates sit on walls the base maze keeps shut: they are pure shortcuts, so
   the wing stays solvable whichever way the clock swings them. */
function pickGates(cells, cols, rows, count, rng) {
  var candidates = [];
  var x, y;
  for (y = 0; y < rows; y++) {
    for (x = 0; x < cols; x++) {
      if (x + 1 < cols && cells[y][x].e) candidates.push({ x: x, y: y, side: "e" });
      if (y + 1 < rows && cells[y][x].s) candidates.push({ x: x, y: y, side: "s" });
    }
  }
  // spread the picks out so gates appear across the whole wing
  candidates.sort(function (a, b) {
    var da = Math.abs(a.x - cols / 2) + Math.abs(a.y - rows / 2);
    var db = Math.abs(b.x - cols / 2) + Math.abs(b.y - rows / 2);
    return da - db;
  });
  var picked = [];
  var step = Math.max(1, Math.floor(candidates.length / (count * 2)));
  for (var i = 0; i < candidates.length && picked.length < count; i += step) {
    var c = candidates[i + Math.floor(rng() * Math.min(step, candidates.length - i))];
    if (c) picked.push({ x: c.x, y: c.y, side: c.side, set: picked.length % 2, open: picked.length % 2 === 0, swing: 0 });
  }
  return picked;
}

function gateBetween(gates, x, y, nx, ny) {
  for (var i = 0; i < gates.length; i++) {
    var g = gates[i];
    if (g.side === "e" && g.y === y && ny === y && ((g.x === x && nx === x + 1) || (g.x === nx && x === nx + 1))) return g;
    if (g.side === "s" && g.x === x && nx === x && ((g.y === y && ny === y + 1) || (g.y === ny && y === ny + 1))) return g;
  }
  return null;
}

function canPass(state, x, y, nx, ny) {
  var cell = state.cells[y][x];
  var g = gateBetween(state.gates, x, y, nx, ny);
  if (g) return g.open;
  if (nx === x + 1) return !cell.e;
  if (nx === x - 1) return !cell.w;
  if (ny === y + 1) return !cell.s;
  if (ny === y - 1) return !cell.n;
  return false;
}

function findPath(state, sx, sy, tx, ty) {
  var cols = state.cols, rows = state.rows;
  var prev = {};
  var queue = [{ x: sx, y: sy }];
  prev[key(sx, sy)] = null;
  var head = 0;
  var dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  while (head < queue.length) {
    var cur = queue[head++];
    if (cur.x === tx && cur.y === ty) break;
    for (var i = 0; i < dirs.length; i++) {
      var nx = cur.x + dirs[i][0], ny = cur.y + dirs[i][1];
      if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) continue;
      if (prev[key(nx, ny)] !== undefined) continue;
      if (!canPass(state, cur.x, cur.y, nx, ny)) continue;
      prev[key(nx, ny)] = cur;
      queue.push({ x: nx, y: ny });
    }
  }
  if (prev[key(tx, ty)] === undefined) return null;
  var path = [];
  var node = { x: tx, y: ty };
  while (node) { path.push(node); node = prev[key(node.x, node.y)]; }
  path.reverse();
  return path;
}

function distancesFrom(state, sx, sy) {
  var dist = {};
  var queue = [{ x: sx, y: sy }];
  dist[key(sx, sy)] = 0;
  var head = 0;
  var dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  while (head < queue.length) {
    var cur = queue[head++];
    for (var i = 0; i < dirs.length; i++) {
      var nx = cur.x + dirs[i][0], ny = cur.y + dirs[i][1];
      if (nx < 0 || ny < 0 || nx >= state.cols || ny >= state.rows) continue;
      if (dist[key(nx, ny)] !== undefined) continue;
      if (!canPass(state, cur.x, cur.y, nx, ny)) continue;
      dist[key(nx, ny)] = dist[key(cur.x, cur.y)] + 1;
      queue.push({ x: nx, y: ny });
    }
  }
  return dist;
}

function pickSeeds(state, rng) {
  var dist = distancesFrom(state, 0, 0);
  var pool = [];
  for (var y = 0; y < state.rows; y++) {
    for (var x = 0; x < state.cols; x++) {
      var d = dist[key(x, y)] || 0;
      if (d >= 8 && !(x === state.cols - 1 && y === state.rows - 1)) pool.push({ x: x, y: y, d: d });
    }
  }
  pool.sort(function (a, b) { return b.d - a.d; });
  var seeds = [];
  var want = [0.95, 0.7, 0.45];
  for (var i = 0; i < want.length && pool.length; i++) {
    var idx = Math.min(pool.length - 1, Math.floor(pool.length * (1 - want[i])) + Math.floor(rng() * 3));
    var pick = pool.splice(idx, 1)[0];
    seeds.push({ x: pick.x, y: pick.y, taken: false });
  }
  return seeds;
}

/* ---------- game state ---------- */
var game = {
  mode: "title",           // title | playing | levelDone | won
  levelIndex: 0,
  state: null,
  player: { cx: 0, cy: 0, px: 0, py: 0, tx: 0, ty: 0, moving: false, face: 1 },
  path: [],
  visited: {},
  seedsGot: 0,
  steps: 0,
  totalSteps: 0,
  levelTime: 0,
  totalTime: 0,
  clock: 0,                // seconds into the current shift cycle
  phase: 0,
  winding: false,
  lastRatchet: -1,
  cell: 30,
  ox: 0,
  oy: 0,
  leafDots: {}
};

function loadLevel(index) {
  var cfg = LEVELS[index];
  var rng = makeRng(cfg.seed);
  var cells = generateMaze(cfg.cols, cfg.rows, rng);
  var state = { cols: cfg.cols, rows: cfg.rows, cells: cells, gates: [], name: cfg.name };
  state.gates = pickGates(cells, cfg.cols, cfg.rows, cfg.gates, rng);
  state.seeds = pickSeeds(state, rng);
  state.exit = { x: cfg.cols - 1, y: cfg.rows - 1 };
  game.state = state;
  game.levelIndex = index;
  game.player.cx = 0; game.player.cy = 0;
  game.player.moving = false;
  game.path = [];
  game.visited = {};
  game.seedsGot = 0;
  game.steps = 0;
  game.levelTime = 0;
  game.clock = 0;
  game.phase = 0;
  game.winding = false;
  game.lastRatchet = -1;
  for (var i = 0; i < state.gates.length; i++) {
    state.gates[i].open = state.gates[i].set === 0;
    state.gates[i].swing = state.gates[i].open ? 1 : 0;
  }
  layoutBoard();
  snapPlayerToCell();
  markVisited(0, 0);
  buildLeafDots(rng);
  setEvent(cfg.name + " — find 3 brass seeds, then the exit gate (bottom right).");
  updateHud();
}

function layoutBoard() {
  var s = game.state;
  var cell = Math.floor(Math.min(board.width / s.cols, board.height / s.rows));
  game.cell = cell;
  game.ox = Math.floor((board.width - cell * s.cols) / 2);
  game.oy = Math.floor((board.height - cell * s.rows) / 2);
}

function cellCenter(cx, cy) {
  return { x: game.ox + (cx + 0.5) * game.cell, y: game.oy + (cy + 0.5) * game.cell };
}

function snapPlayerToCell() {
  var c = cellCenter(game.player.cx, game.player.cy);
  game.player.px = c.x; game.player.py = c.y;
  game.player.tx = c.x; game.player.ty = c.y;
}

function buildLeafDots(rng) {
  game.leafDots = {};
  var s = game.state;
  for (var y = 0; y < s.rows; y++) {
    for (var x = 0; x < s.cols; x++) {
      var dots = [];
      var n = 3 + Math.floor(rng() * 3);
      for (var i = 0; i < n; i++) dots.push({ u: rng(), v: rng(), r: 0.06 + rng() * 0.09, tone: rng() });
      game.leafDots[key(x, y)] = dots;
    }
  }
}

function markVisited(x, y) {
  game.visited[key(x, y)] = true;
  var around = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  for (var i = 0; i < around.length; i++) {
    var nx = x + around[i][0], ny = y + around[i][1];
    if (nx >= 0 && ny >= 0 && nx < game.state.cols && ny < game.state.rows && canPass(game.state, x, y, nx, ny)) {
      game.visited[key(nx, ny)] = true;
    }
  }
}

function setEvent(text) { eventLine.textContent = text; }

function fmtTime(sec) {
  var m = Math.floor(sec / 60);
  var s = Math.floor(sec % 60);
  return m + ":" + (s < 10 ? "0" : "") + s;
}

function updateHud() {
  hudLevel.textContent = (game.levelIndex + 1) + " / " + LEVELS.length;
  hudTime.textContent = fmtTime(game.totalTime);
  hudSteps.textContent = String(game.totalSteps);
  var pips = "";
  for (var i = 0; i < 3; i++) pips += (i < game.seedsGot ? "\u25CF" : "\u25CB") + (i < 2 ? " " : "");
  hudSeeds.textContent = pips;
  var open = game.seedsGot >= 3;
  hudExit.textContent = open ? "OPEN" : "Locked";
  hudExit.className = "stat-value" + (open ? " open" : "");
}

/* ---------- movement ---------- */
function tryStep(dx, dy) {
  if (game.mode !== "playing" || game.player.moving) return false;
  var p = game.player;
  var nx = p.cx + dx, ny = p.cy + dy;
  if (nx < 0 || ny < 0 || nx >= game.state.cols || ny >= game.state.rows) { sndBump(); return false; }
  if (!canPass(game.state, p.cx, p.cy, nx, ny)) { sndBump(); nudge(dx, dy); return false; }
  beginMove(nx, ny);
  return true;
}

var nudgeT = 0, nudgeX = 0, nudgeY = 0;
function nudge(dx, dy) { nudgeT = 0.16; nudgeX = dx; nudgeY = dy; }

function beginMove(nx, ny) {
  var p = game.player;
  if (nx > p.cx) p.face = 1; else if (nx < p.cx) p.face = -1;
  p.cx = nx; p.cy = ny;
  var c = cellCenter(nx, ny);
  p.tx = c.x; p.ty = c.y;
  p.moving = true;
  game.steps++;
  game.totalSteps++;
  sndStep();
}

function arriveCell() {
  var p = game.player;
  markVisited(p.cx, p.cy);
  var s = game.state;
  for (var i = 0; i < s.seeds.length; i++) {
    var seed = s.seeds[i];
    if (!seed.taken && seed.x === p.cx && seed.y === p.cy) {
      seed.taken = true;
      game.seedsGot++;
      sndSeed();
      if (game.seedsGot >= 3) setEvent("All 3 brass seeds gathered — the exit gate is OPEN. Head for the green arch!");
      else setEvent("Brass seed " + game.seedsGot + " of 3 gathered. The hedges rustle approvingly.");
    }
  }
  if (p.cx === s.exit.x && p.cy === s.exit.y) {
    if (game.seedsGot >= 3) { finishLevel(); return; }
    sndLocked();
    setEvent("The exit gate is locked. It needs 3 brass seeds — you carry " + game.seedsGot + ".");
  }
  updateHud();
}

function finishLevel() {
  game.path = [];
  if (game.levelIndex >= LEVELS.length - 1) {
    game.mode = "won";
    sndWin();
    bannerTitle.textContent = "You escaped the Clockwork Greenhouse!";
    bannerText.textContent = "All three wings crossed in " + fmtTime(game.totalTime) + " and " + game.totalSteps + " steps. The gears slow, the hedges bow, and somewhere a brass seed sprouts.";
    bannerBtn.textContent = "Play again";
    banner.classList.remove("hidden");
    setEvent("Greenhouse cleared — total time " + fmtTime(game.totalTime) + ", " + game.totalSteps + " steps.");
  } else {
    game.mode = "levelDone";
    sndWin();
    bannerTitle.textContent = game.state.name + " — cleared!";
    bannerText.textContent = "Wing time " + fmtTime(game.levelTime) + ", " + game.steps + " steps. Total so far: " + fmtTime(game.totalTime) + ", " + game.totalSteps + " steps. The next wing is larger, and its clock is already ticking.";
    bannerBtn.textContent = "Enter " + LEVELS[game.levelIndex + 1].name.split(" — ")[0];
    banner.classList.remove("hidden");
  }
}

function walkTo(tx, ty) {
  if (game.mode !== "playing") return;
  var p = game.player;
  var path = findPath(game.state, p.cx, p.cy, tx, ty);
  if (!path || path.length < 2) { setEvent("No open route there right now — a gate may swing your way soon."); return; }
  game.path = path.slice(1);
  setEvent("Walking the shortest open route (" + game.path.length + " steps). WASD interrupts.");
}

/* ---------- gate clock ---------- */
function updateClock(dt) {
  game.clock += dt;
  var remaining = SHIFT_PERIOD - game.clock;
  var wasWinding = game.winding;
  game.winding = remaining <= WIND_UP;
  if (game.winding) {
    var tick = Math.floor(game.clock * 6);
    if (tick !== game.lastRatchet) { game.lastRatchet = tick; sndRatchet(); }
    if (!wasWinding) setEvent("The gears wind up — brass gates are about to swing!");
  }
  if (game.clock >= SHIFT_PERIOD) {
    game.clock = 0;
    game.phase = 1 - game.phase;
    game.winding = false;
    var s = game.state;
    for (var i = 0; i < s.gates.length; i++) s.gates[i].open = s.gates[i].set === game.phase;
    sndGate();
    setEvent("CLUNK — the brass gates swing. New shortcuts open; old ones close.");
    if (game.path.length) {
      var dest = game.path[game.path.length - 1];
      var p = game.player;
      var repath = findPath(s, p.cx, p.cy, dest.x, dest.y);
      game.path = repath && repath.length > 1 ? repath.slice(1) : [];
    }
  }
  // animate gate swing toward its state
  var gates = game.state.gates;
  for (var j = 0; j < gates.length; j++) {
    var target = gates[j].open ? 1 : 0;
    var speed = game.winding ? 0.6 : 2.4;
    if (gates[j].swing < target) gates[j].swing = Math.min(target, gates[j].swing + dt * speed);
    else if (gates[j].swing > target) gates[j].swing = Math.max(target, gates[j].swing - dt * speed);
  }
  var pct = Math.min(100, (game.clock / SHIFT_PERIOD) * 100);
  clockFill.style.width = pct + "%";
  clockBar.className = game.winding ? "winding" : "";
  clockNote.className = "panel-note" + (game.winding ? " winding" : "");
  clockNote.textContent = game.winding
    ? "Winding up… gates swing in " + Math.max(0, remaining).toFixed(1) + "s!"
    : "Brass gates shift in " + Math.ceil(remaining) + "s. Gold gates are open; shut ones wear hedge.";
}

/* ---------- drawing ---------- */
function drawBoard(now) {
  var s = game.state;
  var cell = game.cell;
  // glasshouse backdrop: pale panes + light rays
  var grad = ctx.createLinearGradient(0, 0, board.width, board.height);
  grad.addColorStop(0, "#f3e9c9");
  grad.addColorStop(0.5, "#e9e3bd");
  grad.addColorStop(1, "#dfe5b8");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, board.width, board.height);
  ctx.save();
  ctx.globalAlpha = 0.16;
  ctx.fillStyle = "#ffffff";
  for (var r = 0; r < 4; r++) {
    var rx = ((now * 0.01 + r * 230) % (board.width + 260)) - 130;
    ctx.beginPath();
    ctx.moveTo(rx, 0); ctx.lineTo(rx + 70, 0); ctx.lineTo(rx + 190, board.height); ctx.lineTo(rx + 120, board.height);
    ctx.closePath(); ctx.fill();
  }
  ctx.restore();
  ctx.strokeStyle = "rgba(124,90,30,0.18)";
  ctx.lineWidth = 1;
  for (var gx = 0; gx <= board.width; gx += 65) { ctx.beginPath(); ctx.moveTo(gx, 0); ctx.lineTo(gx, board.height); ctx.stroke(); }
  for (var gy = 0; gy <= board.height; gy += 65) { ctx.beginPath(); ctx.moveTo(0, gy); ctx.lineTo(board.width, gy); ctx.stroke(); }

  // terracotta path tiles
  var x, y;
  for (y = 0; y < s.rows; y++) {
    for (x = 0; x < s.cols; x++) {
      var px = game.ox + x * cell, py = game.oy + y * cell;
      ctx.fillStyle = (x + y) % 2 === 0 ? "#d99a63" : "#cf8a52";
      ctx.fillRect(px, py, cell, cell);
      ctx.fillStyle = "rgba(255,240,210,0.25)";
      ctx.fillRect(px + 2, py + 2, cell - 4, 3);
    }
  }

  // auto-walk route dots
  if (game.path.length) {
    ctx.fillStyle = "rgba(255,248,220,0.85)";
    for (var pi = 0; pi < game.path.length; pi++) {
      var pc = cellCenter(game.path[pi].x, game.path[pi].y);
      ctx.beginPath(); ctx.arc(pc.x, pc.y, Math.max(2, cell * 0.09), 0, Math.PI * 2); ctx.fill();
    }
  }

  drawSeeds(now);
  drawHedges();
  drawExit(now);
  drawGates(now);
  drawPlayer(now);
}

function drawSeeds(now) {
  var s = game.state, cell = game.cell;
  for (var i = 0; i < s.seeds.length; i++) {
    var seed = s.seeds[i];
    if (seed.taken) continue;
    var c = cellCenter(seed.x, seed.y);
    var pulse = 1 + Math.sin(now * 0.005 + i * 2) * 0.12;
    var r = cell * 0.26 * pulse;
    ctx.save();
    ctx.shadowColor = "rgba(232,182,76,0.9)";
    ctx.shadowBlur = 14;
    ctx.fillStyle = "#e8b64c";
    ctx.beginPath(); ctx.arc(c.x, c.y, r, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
    ctx.fillStyle = "#8a5f14";
    ctx.beginPath();
    ctx.ellipse(c.x, c.y, r * 0.42, r * 0.62, 0.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#fff3cf";
    ctx.lineWidth = 1.6;
    var sp = r * 1.35;
    ctx.beginPath();
    ctx.moveTo(c.x - sp, c.y); ctx.lineTo(c.x + sp, c.y);
    ctx.moveTo(c.x, c.y - sp); ctx.lineTo(c.x, c.y + sp);
    ctx.stroke();
  }
}

function drawExit(now) {
  var s = game.state, cell = game.cell;
  var px = game.ox + s.exit.x * cell, py = game.oy + s.exit.y * cell;
  var open = game.seedsGot >= 3;
  ctx.fillStyle = open ? "#57c46a" : "#7d8b6a";
  ctx.fillRect(px + 2, py + 2, cell - 4, cell - 4);
  if (open) {
    ctx.save();
    ctx.globalAlpha = 0.35 + Math.sin(now * 0.006) * 0.15;
    ctx.fillStyle = "#d6ffd9";
    ctx.fillRect(px + 2, py + 2, cell - 4, cell - 4);
    ctx.restore();
  }
  // arch
  ctx.strokeStyle = "#5a4320";
  ctx.lineWidth = Math.max(2, cell * 0.09);
  ctx.beginPath();
  ctx.arc(px + cell / 2, py + cell * 0.62, cell * 0.34, Math.PI, 0);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(px + cell * 0.16, py + cell * 0.62); ctx.lineTo(px + cell * 0.16, py + cell * 0.94);
  ctx.moveTo(px + cell * 0.84, py + cell * 0.62); ctx.lineTo(px + cell * 0.84, py + cell * 0.94);
  ctx.stroke();
  ctx.font = "bold " + Math.max(10, Math.floor(cell * 0.34)) + "px Georgia, serif";
  ctx.textAlign = "center";
  ctx.lineWidth = 3;
  ctx.strokeStyle = "rgba(255,250,230,0.9)";
  ctx.strokeText("EXIT", px + cell / 2, py + cell * 0.58);
  ctx.fillStyle = "#173d1e";
  ctx.fillText("EXIT", px + cell / 2, py + cell * 0.58);
  if (!open) {
    ctx.fillStyle = "#3c2c10";
    var lw = cell * 0.3, lh = cell * 0.24;
    ctx.fillRect(px + cell / 2 - lw / 2, py + cell * 0.66, lw, lh);
    ctx.strokeStyle = "#3c2c10";
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(px + cell / 2, py + cell * 0.66, lw * 0.32, Math.PI, 0); ctx.stroke();
  }
}

function hedgeSegment(x1, y1, x2, y2, thick) {
  ctx.strokeStyle = "#1d4a24";
  ctx.lineWidth = thick + 3;
  ctx.lineCap = "round";
  ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
  ctx.strokeStyle = "#2e6b34";
  ctx.lineWidth = thick;
  ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
}

function drawHedges() {
  var s = game.state, cell = game.cell;
  var thick = Math.max(5, cell * 0.34);
  var x, y;
  for (y = 0; y < s.rows; y++) {
    for (x = 0; x < s.cols; x++) {
      var c = s.cells[y][x];
      var px = game.ox + x * cell, py = game.oy + y * cell;
      if (c.n) hedgeSegment(px, py, px + cell, py, thick);
      if (c.w) hedgeSegment(px, py, px, py + cell, thick);
      if (y === s.rows - 1 && c.s) hedgeSegment(px, py + cell, px + cell, py + cell, thick);
      if (x === s.cols - 1 && c.e) hedgeSegment(px + cell, py, px + cell, py + cell, thick);
    }
  }
  // leaf texture dots along the hedge tops
  for (y = 0; y < s.rows; y++) {
    for (x = 0; x < s.cols; x++) {
      var dots = game.leafDots[key(x, y)] || [];
      var cx = game.ox + x * cell, cy = game.oy + y * cell;
      for (var i = 0; i < dots.length; i++) {
        var d = dots[i];
        ctx.fillStyle = d.tone > 0.85 ? "#e8a2b4" : (d.tone > 0.45 ? "#4c9455" : "#3a7d42");
        ctx.beginPath();
        ctx.arc(cx + d.u * cell, cy + d.v * cell * 0.22, Math.max(1.2, d.r * cell), 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
}

function drawGear(cx, cy, r, angle, color) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(angle);
  ctx.fillStyle = color;
  for (var i = 0; i < 8; i++) {
    ctx.rotate(Math.PI / 4);
    ctx.fillRect(-r * 0.18, -r * 1.15, r * 0.36, r * 0.5);
  }
  ctx.beginPath(); ctx.arc(0, 0, r * 0.78, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "#f3e9c9";
  ctx.beginPath(); ctx.arc(0, 0, r * 0.3, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

function drawGates(now) {
  var s = game.state, cell = game.cell;
  var thick = Math.max(5, cell * 0.34);
  for (var i = 0; i < s.gates.length; i++) {
    var g = s.gates[i];
    var px = game.ox + g.x * cell, py = game.oy + g.y * cell;
    var slide = g.swing; // 1 = fully open
    ctx.save();
    if (g.side === "e") {
      var gx = px + cell;
      // brass floor plate
      ctx.fillStyle = "#c9a24d";
      ctx.fillRect(gx - 3, py + cell * 0.12, 6, cell * 0.76);
      // hedge door slides away as it opens
      var doorH = cell * (1 - slide * 0.92);
      if (doorH > 2) hedgeSegment(gx, py + (cell - doorH) / 2, gx, py + (cell + doorH) / 2, thick);
      ctx.fillStyle = "#7c5a1e";
      ctx.fillRect(gx - 4, py + 1, 8, 6);
      ctx.fillRect(gx - 4, py + cell - 7, 8, 6);
      drawGear(gx, py + cell / 2, Math.max(5, cell * 0.2), game.winding ? now * 0.02 : i * 0.7, "#b8862f");
    } else {
      var gy = py + cell;
      ctx.fillStyle = "#c9a24d";
      ctx.fillRect(px + cell * 0.12, gy - 3, cell * 0.76, 6);
      var doorW = cell * (1 - slide * 0.92);
      if (doorW > 2) hedgeSegment(px + (cell - doorW) / 2, gy, px + (cell + doorW) / 2, gy, thick);
      ctx.fillStyle = "#7c5a1e";
      ctx.fillRect(px + 1, gy - 4, 6, 8);
      ctx.fillRect(px + cell - 7, gy - 4, 6, 8);
      drawGear(px + cell / 2, gy, Math.max(5, cell * 0.2), game.winding ? now * 0.02 : i * 0.7, "#b8862f");
    }
    ctx.restore();
  }
}

function drawPlayer(now) {
  var p = game.player, cell = game.cell;
  var bob = p.moving ? Math.sin(now * 0.03) * cell * 0.04 : 0;
  var nx = 0, ny = 0;
  if (nudgeT > 0) { var k = Math.sin((nudgeT / 0.16) * Math.PI) * cell * 0.12; nx = nudgeX * k; ny = nudgeY * k; }
  var x = p.px + nx, y = p.py + ny + bob;
  var r = cell * 0.34;
  // shadow
  ctx.fillStyle = "rgba(60,35,10,0.3)";
  ctx.beginPath(); ctx.ellipse(x, y + r * 0.85, r * 0.8, r * 0.3, 0, 0, Math.PI * 2); ctx.fill();
  // overalls body
  ctx.fillStyle = "#2e6b34";
  ctx.beginPath(); ctx.arc(x, y + r * 0.35, r * 0.72, 0, Math.PI * 2); ctx.fill();
  // face
  ctx.fillStyle = "#f2c79b";
  ctx.beginPath(); ctx.arc(x, y - r * 0.18, r * 0.55, 0, Math.PI * 2); ctx.fill();
  // eyes
  ctx.fillStyle = "#22301f";
  ctx.beginPath(); ctx.arc(x - r * 0.2 + p.face * r * 0.08, y - r * 0.2, r * 0.09, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(x + r * 0.2 + p.face * r * 0.08, y - r * 0.2, r * 0.09, 0, Math.PI * 2); ctx.fill();
  // straw hat
  ctx.fillStyle = "#e8b64c";
  ctx.beginPath(); ctx.ellipse(x, y - r * 0.55, r * 0.85, r * 0.28, 0, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(x, y - r * 0.62, r * 0.42, Math.PI, 0); ctx.fill();
  ctx.fillStyle = "#b8862f";
  ctx.fillRect(x - r * 0.42, y - r * 0.68, r * 0.84, r * 0.12);
}

function drawMinimap() {
  var s = game.state;
  var mw = mini.width, mh = mini.height;
  mctx.fillStyle = "#20301e";
  mctx.fillRect(0, 0, mw, mh);
  var cw = mw / s.cols, ch = mh / s.rows;
  var x, y;
  for (y = 0; y < s.rows; y++) {
    for (x = 0; x < s.cols; x++) {
      if (!game.visited[key(x, y)]) continue;
      mctx.fillStyle = "#d99a63";
      mctx.fillRect(x * cw, y * ch, cw, ch);
      var c = s.cells[y][x];
      mctx.strokeStyle = "#2e6b34";
      mctx.lineWidth = 2;
      mctx.beginPath();
      if (c.n) { mctx.moveTo(x * cw, y * ch); mctx.lineTo((x + 1) * cw, y * ch); }
      if (c.w) { mctx.moveTo(x * cw, y * ch); mctx.lineTo(x * cw, (y + 1) * ch); }
      if (c.s) { mctx.moveTo(x * cw, (y + 1) * ch); mctx.lineTo((x + 1) * cw, (y + 1) * ch); }
      if (c.e) { mctx.moveTo((x + 1) * cw, y * ch); mctx.lineTo((x + 1) * cw, (y + 1) * ch); }
      mctx.stroke();
    }
  }
  // seeds appear once their cell is explored
  for (var i = 0; i < s.seeds.length; i++) {
    var seed = s.seeds[i];
    if (seed.taken || !game.visited[key(seed.x, seed.y)]) continue;
    mctx.fillStyle = "#e8b64c";
    mctx.beginPath(); mctx.arc((seed.x + 0.5) * cw, (seed.y + 0.5) * ch, Math.max(2, cw * 0.28), 0, Math.PI * 2); mctx.fill();
  }
  // exit arch marker always faintly charted, bright once explored
  var ex = (s.exit.x + 0.5) * cw, ey = (s.exit.y + 0.5) * ch;
  mctx.fillStyle = game.visited[key(s.exit.x, s.exit.y)] ? "#57c46a" : "rgba(87,196,106,0.45)";
  mctx.fillRect(ex - cw * 0.4, ey - ch * 0.4, cw * 0.8, ch * 0.8);
  // player
  var p = game.player;
  mctx.fillStyle = "#ff8c42";
  mctx.strokeStyle = "#fff3cf";
  mctx.lineWidth = 1.5;
  mctx.beginPath(); mctx.arc((p.cx + 0.5) * cw, (p.cy + 0.5) * ch, Math.max(2.5, cw * 0.32), 0, Math.PI * 2); mctx.fill(); mctx.stroke();
}

/* ---------- main loop ---------- */
var lastTs = 0;
function frame(ts) {
  requestAnimationFrame(frame);
  if (!lastTs) lastTs = ts;
  var dt = Math.min(0.05, (ts - lastTs) / 1000);
  lastTs = ts;
  if (game.mode === "playing" && game.paused) {
    drawBoard(ts);
    drawMinimap();
    ctx.fillStyle = "rgba(24,38,20,0.45)";
    ctx.fillRect(0, 0, board.width, board.height);
    ctx.fillStyle = "#fff7e0";
    ctx.font = "bold 34px Georgia, serif";
    ctx.textAlign = "center";
    ctx.fillText("PAUSED — press P to resume", board.width / 2, board.height / 2);
    return;
  }
  if (game.mode === "playing") {
    game.levelTime += dt;
    game.totalTime += dt;
    updateClock(dt);
    if (nudgeT > 0) nudgeT -= dt;
    var p = game.player;
    if (p.moving) {
      var speed = game.cell * 7.5;
      var dx = p.tx - p.px, dy = p.ty - p.py;
      var dist = Math.sqrt(dx * dx + dy * dy);
      var step = speed * dt;
      if (dist <= step) {
        p.px = p.tx; p.py = p.ty; p.moving = false;
        arriveCell();
      } else {
        p.px += (dx / dist) * step;
        p.py += (dy / dist) * step;
      }
    }
    if (!p.moving && game.mode === "playing" && game.path.length) {
      var next = game.path[0];
      if (canPass(game.state, p.cx, p.cy, next.x, next.y)) {
        game.path.shift();
        beginMove(next.x, next.y);
      } else {
        var dest = game.path[game.path.length - 1];
        var repath = findPath(game.state, p.cx, p.cy, dest.x, dest.y);
        game.path = repath && repath.length > 1 ? repath.slice(1) : [];
        if (!game.path.length) setEvent("A gate closed your route. The clock will swing it back — or find another way.");
      }
    }
    if (Math.floor(game.totalTime * 4) !== Math.floor((game.totalTime - dt) * 4)) updateHud();
  }
  drawBoard(ts);
  drawMinimap();
}

/* ---------- input ---------- */
var KEY_DIRS = {
  ArrowUp: [0, -1], KeyW: [0, -1],
  ArrowDown: [0, 1], KeyS: [0, 1],
  ArrowLeft: [-1, 0], KeyA: [-1, 0],
  ArrowRight: [1, 0], KeyD: [1, 0]
};

document.addEventListener("keydown", function (ev) {
  ensureAudio();
  if (game.mode === "title" && (ev.code === "Enter" || ev.code === "Space")) { startGame(); return; }
  if ((game.mode === "levelDone" || game.mode === "won") && ev.code === "Enter") { bannerAction(); return; }
  if (game.mode !== "playing") return;
  var dir = KEY_DIRS[ev.code];
  if (dir) {
    ev.preventDefault();
    game.path = [];
    tryStep(dir[0], dir[1]);
  } else if (ev.code === "KeyP") {
    game.paused = !game.paused;
    setEvent(game.paused ? "Paused. The greenhouse clock holds its breath. Press P to resume." : "Resumed — the gears turn again.");
    beep(game.paused ? 330 : 523, 0.09, "triangle", 0.06);
  } else if (ev.code === "KeyR") {
    game.totalSteps -= game.steps;
    game.totalTime -= game.levelTime;
    loadLevel(game.levelIndex);
    setEvent("Level restarted. The gears rewind; the seeds hide again.");
  }
});

board.addEventListener("click", function (ev) {
  ensureAudio();
  if (game.mode !== "playing") return;
  var rect = board.getBoundingClientRect();
  var mx = (ev.clientX - rect.left) * (board.width / rect.width);
  var my = (ev.clientY - rect.top) * (board.height / rect.height);
  var cx = Math.floor((mx - game.ox) / game.cell);
  var cy = Math.floor((my - game.oy) / game.cell);
  if (cx < 0 || cy < 0 || cx >= game.state.cols || cy >= game.state.rows) return;
  walkTo(cx, cy);
});

function startGame() {
  ensureAudio();
  game.totalTime = 0;
  game.totalSteps = 0;
  loadLevel(0);
  game.mode = "playing";
  titleScreen.classList.add("hidden");
  banner.classList.add("hidden");
  beep(659, 0.12, "triangle", 0.08);
  beep(880, 0.16, "triangle", 0.08, 0.1);
}

function bannerAction() {
  ensureAudio();
  banner.classList.add("hidden");
  if (game.mode === "won") { startGame(); return; }
  loadLevel(game.levelIndex + 1);
  game.mode = "playing";
}

startBtn.addEventListener("click", startGame);
bannerBtn.addEventListener("click", bannerAction);
soundBtn.addEventListener("click", function () {
  soundOn = !soundOn;
  soundBtn.textContent = soundOn ? "Sound: on" : "Sound: off";
  if (soundOn) { ensureAudio(); beep(880, 0.1, "sine", 0.07); }
});

/* ---------- test hooks (also handy for curious players) ---------- */
window.CG = {
  start: startGame,
  gotoLevel: function (n) {
    ensureAudio();
    titleScreen.classList.add("hidden");
    banner.classList.add("hidden");
    loadLevel(Math.max(0, Math.min(LEVELS.length - 1, n - 1)));
    game.mode = "playing";
  },
  forceShift: function () { game.clock = SHIFT_PERIOD - 0.01; },
  windNow: function () { game.clock = SHIFT_PERIOD - WIND_UP + 0.4; },
  collectSeeds: function () {
    var s = game.state;
    for (var i = 0; i < s.seeds.length; i++) s.seeds[i].taken = true;
    game.seedsGot = 3;
    updateHud();
  },
  winNow: function () {
    this.collectSeeds();
    game.player.cx = game.state.exit.x;
    game.player.cy = game.state.exit.y;
    snapPlayerToCell();
    markVisited(game.player.cx, game.player.cy);
    finishLevel();
  },
  move: function (dx, dy) { return tryStep(dx, dy); },
  walkTo: walkTo,
  getState: function () {
    return {
      mode: game.mode,
      level: game.levelIndex + 1,
      px: game.player.cx,
      py: game.player.cy,
      steps: game.totalSteps,
      seeds: game.seedsGot,
      time: game.totalTime,
      visited: Object.keys(game.visited).length,
      cells: game.state.cols * game.state.rows,
      gatesOpen: game.state.gates.filter(function (g) { return g.open; }).length,
      gates: game.state.gates.length
    };
  }
};

loadLevel(0);
requestAnimationFrame(frame);
