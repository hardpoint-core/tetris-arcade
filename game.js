"use strict";

const COLS = 10;
const ROWS = 20;
const BLOCK = 30;

const COLORS = {
  I: "#42dbe8",
  J: "#5979ff",
  L: "#ff9f43",
  O: "#ffd84a",
  S: "#54df9b",
  T: "#b178ff",
  Z: "#ff5576"
};

const SHAPES = {
  I: [[1, 1, 1, 1]],
  J: [[1, 0, 0], [1, 1, 1]],
  L: [[0, 0, 1], [1, 1, 1]],
  O: [[1, 1], [1, 1]],
  S: [[0, 1, 1], [1, 1, 0]],
  T: [[0, 1, 0], [1, 1, 1]],
  Z: [[1, 1, 0], [0, 1, 1]]
};

const boardCanvas = document.querySelector("#board");
const boardCtx = boardCanvas.getContext("2d");
const holdCanvas = document.querySelector("#holdCanvas");
const holdCtx = holdCanvas.getContext("2d");
const nextCanvas = document.querySelector("#nextCanvas");
const nextCtx = nextCanvas.getContext("2d");
const overlay = document.querySelector("#startOverlay");
const overlayTitle = document.querySelector("#overlayTitle");
const overlayHint = document.querySelector("#overlayHint");
const startButton = document.querySelector("#startButton");
const soundButton = document.querySelector("#soundButton");

let grid;
let active;
let nextQueue = [];
let held = null;
let canHold = true;
let score = 0;
let lines = 0;
let level = 1;
let running = false;
let paused = false;
let gameOver = false;
let lastTime = 0;
let dropCounter = 0;
let particles = [];
let soundEnabled = true;
let audioContext = null;

function createGrid() {
  return Array.from({ length: ROWS }, () => Array(COLS).fill(null));
}

function randomPiece() {
  const types = ["I", "J", "L", "O", "S", "T", "Z"];
  const type = types[Math.floor(Math.random() * types.length)];
  return {
    type,
    matrix: SHAPES[type].map(row => [...row]),
    x: Math.floor((COLS - SHAPES[type][0].length) / 2),
    y: type === "I" ? 0 : 0
  };
}

function refillQueue() {
  while (nextQueue.length < 5) nextQueue.push(randomPiece());
}

function spawn() {
  refillQueue();
  active = nextQueue.shift();
  active.x = Math.floor((COLS - active.matrix[0].length) / 2);
  active.y = 0;
  refillQueue();
  canHold = true;
  if (collides(active)) endGame();
}

function collides(piece, matrix = piece.matrix, offsetX = piece.x, offsetY = piece.y) {
  for (let y = 0; y < matrix.length; y++) {
    for (let x = 0; x < matrix[y].length; x++) {
      if (!matrix[y][x]) continue;
      const boardX = offsetX + x;
      const boardY = offsetY + y;
      if (boardX < 0 || boardX >= COLS || boardY >= ROWS) return true;
      if (boardY >= 0 && grid[boardY][boardX]) return true;
    }
  }
  return false;
}

function move(direction) {
  if (!running || paused || gameOver) return;
  active.x += direction;
  if (collides(active)) active.x -= direction;
  else playTone(110, 0.018, "sine", 0.025);
}

function rotate() {
  if (!running || paused || gameOver) return;
  if (active.type === "O") return;
  const matrix = active.matrix[0].map((_, index) =>
    active.matrix.map(row => row[index]).reverse()
  );
  const oldX = active.x;
  for (const kick of [0, -1, 1, -2, 2]) {
    active.x = oldX + kick;
    if (!collides(active, matrix)) {
      active.matrix = matrix;
      playTone(240, 0.028, "triangle", 0.04);
      return;
    }
  }
  active.x = oldX;
}

function softDrop() {
  if (!running || paused || gameOver) return;
  active.y++;
  if (collides(active)) {
    active.y--;
    lockPiece();
  } else {
    score += 1;
    updateStats();
  }
  dropCounter = 0;
}

function hardDrop() {
  if (!running || paused || gameOver) return;
  let distance = 0;
  while (!collides(active, active.matrix, active.x, active.y + 1)) {
    active.y++;
    distance++;
  }
  score += distance * 2;
  lockPiece();
  dropCounter = 0;
}

function hold() {
  if (!running || paused || gameOver || !canHold) return;
  if (held) {
    const current = held;
    held = active;
    active = current;
    active.matrix = SHAPES[active.type].map(row => [...row]);
    active.x = Math.floor((COLS - active.matrix[0].length) / 2);
    active.y = 0;
  } else {
    held = active;
    spawn();
  }
  canHold = false;
  playTone(180, 0.06, "triangle", 0.05);
  if (collides(active)) endGame();
}

function lockPiece() {
  active.matrix.forEach((row, y) => {
    row.forEach((value, x) => {
      if (value) {
        const boardY = active.y + y;
        if (boardY >= 0) grid[boardY][active.x + x] = active.type;
      }
    });
  });
  playTone(70, 0.045, "square", 0.025);
  clearLines();
  spawn();
}

function clearLines() {
  let cleared = 0;
  for (let y = ROWS - 1; y >= 0; y--) {
    if (grid[y].every(Boolean)) {
      const removed = grid.splice(y, 1)[0];
      grid.unshift(Array(COLS).fill(null));
      removed.forEach((type, x) => createBurst(x, y, type));
      cleared++;
      y++;
    }
  }
  if (!cleared) return;

  const rewards = [0, 100, 300, 500, 800];
  score += rewards[cleared] * level;
  lines += cleared;
  level = Math.floor(lines / 10) + 1;
  playLineSound(cleared);
  updateStats();
}

function endGame() {
  gameOver = true;
  running = false;
  overlayTitle.textContent = "GAME OVER";
  overlayHint.textContent = `${score.toLocaleString()} points — run complete`;
  startButton.textContent = "TRY AGAIN";
  overlay.classList.remove("hidden");
  playTone(55, 0.35, "sawtooth", 0.07);
}

function togglePause() {
  if (!running || gameOver) return;
  paused = !paused;
  if (paused) {
    overlayTitle.textContent = "PAUSED";
    overlayHint.textContent = "Press P to resume";
    startButton.textContent = "RESUME";
    overlay.classList.remove("hidden");
  } else {
    overlay.classList.add("hidden");
  }
}

function startGame() {
  grid = createGrid();
  held = null;
  nextQueue = [];
  particles = [];
  score = 0;
  lines = 0;
  level = 1;
  gameOver = false;
  paused = false;
  running = true;
  dropCounter = 0;
  lastTime = performance.now();
  spawn();
  updateStats();
  overlay.classList.add("hidden");
  playTone(330, 0.05, "sine", 0.05);
  requestAnimationFrame(update);
}

function update(time = 0) {
  if (!running) {
    draw();
    return;
  }
  const delta = Math.min(time - lastTime, 100);
  lastTime = time;
  if (!paused) {
    dropCounter += delta;
    if (dropCounter > Math.max(100, 800 - (level - 1) * 65)) softDrop();
  }
  draw();
  updateParticles(delta);
  requestAnimationFrame(update);
}

function draw() {
  boardCtx.clearRect(0, 0, boardCanvas.width, boardCanvas.height);
  boardCtx.fillStyle = "#090711";
  boardCtx.fillRect(0, 0, boardCanvas.width, boardCanvas.height);

  boardCtx.strokeStyle = "rgba(190, 180, 220, 0.055)";
  boardCtx.lineWidth = 1;
  for (let x = 1; x < COLS; x++) {
    boardCtx.beginPath();
    boardCtx.moveTo(x * BLOCK + 0.5, 0);
    boardCtx.lineTo(x * BLOCK + 0.5, boardCanvas.height);
    boardCtx.stroke();
  }
  for (let y = 1; y < ROWS; y++) {
    boardCtx.beginPath();
    boardCtx.moveTo(0, y * BLOCK + 0.5);
    boardCtx.lineTo(boardCanvas.width, y * BLOCK + 0.5);
    boardCtx.stroke();
  }

  grid?.forEach((row, y) => row.forEach((type, x) => {
    if (type) drawBlock(boardCtx, x * BLOCK, y * BLOCK, COLORS[type], BLOCK);
  }));

  if (active && running) {
    let ghostY = active.y;
    while (!collides(active, active.matrix, active.x, ghostY + 1)) ghostY++;
    active.matrix.forEach((row, y) => row.forEach((value, x) => {
      if (value) drawGhost((active.x + x) * BLOCK, (ghostY + y) * BLOCK, COLORS[active.type]);
    }));

    active.matrix.forEach((row, y) => row.forEach((value, x) => {
      if (value) drawBlock(boardCtx, (active.x + x) * BLOCK, (active.y + y) * BLOCK, COLORS[active.type], BLOCK);
    }));
  }

  particles.forEach(particle => {
    boardCtx.globalAlpha = particle.life;
    boardCtx.fillStyle = particle.color;
    boardCtx.fillRect(particle.x, particle.y, particle.size, particle.size);
  });
  boardCtx.globalAlpha = 1;

  drawPreview(holdCtx, held, holdCanvas);
  drawQueue();
}

function drawBlock(ctx, x, y, color, size) {
  const gap = 2;
  ctx.fillStyle = color;
  ctx.shadowColor = color;
  ctx.shadowBlur = 8;
  ctx.fillRect(x + gap, y + gap, size - gap * 2, size - gap * 2);
  ctx.shadowBlur = 0;

  ctx.fillStyle = "rgba(255,255,255,.22)";
  ctx.fillRect(x + gap, y + gap, size - gap * 2, 3);
  ctx.fillRect(x + gap, y + gap, 3, size - gap * 2);
  ctx.fillStyle = "rgba(0,0,0,.18)";
  ctx.fillRect(x + size - gap - 3, y + gap + 3, 3, size - gap * 2 - 3);
  ctx.fillRect(x + gap + 3, y + size - gap - 3, size - gap * 2 - 3, 3);
}

function drawGhost(x, y) {
  boardCtx.strokeStyle = "rgba(255,255,255,.16)";
  boardCtx.lineWidth = 2;
  boardCtx.strokeRect(x + 4, y + 4, BLOCK - 8, BLOCK - 8);
}

function drawPreview(ctx, piece, canvas) {
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  if (!piece) return;
  drawPiecePreview(ctx, piece, canvas.width, canvas.height);
}

function drawPiecePreview(ctx, piece, width, height) {
  const size = 24;
  const matrix = SHAPES[piece.type];
  const px = (width - matrix[0].length * size) / 2;
  const py = (height - matrix.length * size) / 2;
  matrix.forEach((row, y) => row.forEach((value, x) => {
    if (value) drawBlock(ctx, px + x * size, py + y * size, COLORS[piece.type], size);
  }));
}

function drawQueue() {
  nextCtx.clearRect(0, 0, nextCanvas.width, nextCanvas.height);
  nextQueue.slice(0, 3).forEach((piece, index) => {
    nextCtx.save();
    nextCtx.beginPath();
    nextCtx.rect(0, index * 144, 144, 144);
    nextCtx.clip();
    const size = 24;
    const matrix = SHAPES[piece.type];
    const px = (144 - matrix[0].length * size) / 2;
    const py = index * 144 + (144 - matrix.length * size) / 2;
    matrix.forEach((row, y) => row.forEach((value, x) => {
      if (value) drawBlock(nextCtx, px + x * size, py + y * size, COLORS[piece.type], size);
    }));
    nextCtx.restore();
  });
}

function createBurst(column, row, type) {
  for (let i = 0; i < 7; i++) {
    particles.push({
      x: column * BLOCK + 15,
      y: row * BLOCK + 15,
      vx: (Math.random() - 0.5) * 0.18,
      vy: -Math.random() * 0.14 - 0.04,
      life: 1,
      size: 3 + Math.random() * 4,
      color: COLORS[type]
    });
  }
}

function updateParticles(delta) {
  particles.forEach(particle => {
    particle.x += particle.vx * delta;
    particle.y += particle.vy * delta;
    particle.vy += 0.00045 * delta;
    particle.life -= 0.0018 * delta;
  });
  particles = particles.filter(particle => particle.life > 0);
}

function updateStats() {
  document.querySelector("#score").textContent = String(score).padStart(6, "0");
  document.querySelector("#lines").textContent = lines;
  document.querySelector("#level").textContent = level;
}

function playTone(frequency, duration, type = "sine", volume = 0.04) {
  if (!soundEnabled) return;
  audioContext ||= new (window.AudioContext || window.webkitAudioContext)();
  const oscillator = audioContext.createOscillator();
  const gain = audioContext.createGain();
  oscillator.type = type;
  oscillator.frequency.value = frequency;
  gain.gain.setValueAtTime(volume, audioContext.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.001, audioContext.currentTime + duration);
  oscillator.connect(gain).connect(audioContext.destination);
  oscillator.start();
  oscillator.stop(audioContext.currentTime + duration);
}

function playLineSound(count) {
  [220, 300, 420, 560].slice(0, count).forEach((frequency, index) => {
    setTimeout(() => playTone(frequency, 0.09, "square", 0.035), index * 45);
  });
}

document.addEventListener("keydown", event => {
  const handled = ["ArrowLeft", "ArrowRight", "ArrowDown", "ArrowUp", " ", "c", "C", "p", "P", "Enter"];
  if (handled.includes(event.key)) event.preventDefault();
  if (event.key === "Enter" && (!running || gameOver)) startGame();
  else if (event.key === "p" || event.key === "P") togglePause();
  else if (paused) return;
  else if (event.key === "ArrowLeft") move(-1);
  else if (event.key === "ArrowRight") move(1);
  else if (event.key === "ArrowDown") softDrop();
  else if (event.key === "ArrowUp") rotate();
  else if (event.key === " ") hardDrop();
  else if (event.key === "c" || event.key === "C") hold();
});

document.querySelectorAll("[data-action]").forEach(button => {
  button.addEventListener("pointerdown", event => {
    event.preventDefault();
    const action = button.dataset.action;
    if (action === "left") move(-1);
    if (action === "right") move(1);
    if (action === "down") softDrop();
    if (action === "rotate") rotate();
    if (action === "drop") hardDrop();
  });
});

startButton.addEventListener("click", () => {
  if (paused) togglePause();
  else startGame();
});

soundButton.addEventListener("click", () => {
  soundEnabled = !soundEnabled;
  soundButton.classList.toggle("muted", !soundEnabled);
  soundButton.setAttribute("aria-label", soundEnabled ? "Mute sound" : "Enable sound");
  if (soundEnabled) playTone(420, 0.06, "sine", 0.04);
});

grid = createGrid();
nextQueue = [randomPiece(), randomPiece(), randomPiece()];
updateStats();
draw();
