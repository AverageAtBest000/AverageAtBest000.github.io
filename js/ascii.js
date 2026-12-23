// Dithered ASCII patterns behind the home page header.
// Each pattern is a function that returns a brightness from 0 to 1 for a point and a time.
// Ordered dithering turns that brightness into four tones, and each tone has its own characters.
// The tone colors are --tone-1 to --tone-4 in css/style.css.

const CELL_W = 8, CELL_H = 12;          // pixels per character
const FONT = '700 13px ui-monospace, "SF Mono", Menlo, Consolas, "Liberation Mono", monospace';
const TONES = [".:", "+x", "xX", "#@"]; // characters for each tone, dark to light
const FPS = 15;
const SECONDS_EACH = 14;                // time on each pattern
const DISSOLVE = 2;                     // seconds to change from one to the next

/* ---------- Helpers ---------- */
const { sin, cos, abs, hypot, atan2, log, floor, min, max, PI } = Math;
const clamp = (v) => min(1, max(0, v));
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };

// Fixed random table, so the patterns are the same on every visit
const table = new Float32Array(512);
for (let i = 0, s = 7; i < 512; i++) { s = (s * 16807) % 2147483647; table[i] = s / 2147483647; }
const at = (x, y, z) => table[(x * 37 + y * 101 + z * 197) & 511];

// Smooth 3D noise from 0 to 1
function noise(x, y, z) {
  const i = floor(x), j = floor(y), k = floor(z);
  let u = x - i, v = y - j, w = z - k;
  u *= u * (3 - 2 * u); v *= v * (3 - 2 * v); w *= w * (3 - 2 * w);
  const layer = (n) => {
    const a = at(i, j, n), b = at(i + 1, j, n), c = at(i, j + 1, n), d = at(i + 1, j + 1, n);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  };
  const near = layer(k);
  return near + (layer(k + 1) - near) * w;
}

/* ---------- Patterns: x and y are 0 at the center, about 1 at the edge ---------- */
const PATTERNS = [
  // Mandala
  (x, y, t) => {
    const r = hypot(x, y), slice = PI / 5;
    let a = atan2(y, x) + t * 0.05;
    a = abs(((a % (2 * slice)) + 2 * slice) % (2 * slice) - slice);
    const u = r * cos(a), v = r * sin(a);
    const n = noise(u * 3.2 - t * 0.22, v * 3.2 + 2, t * 0.09);
    return (0.5 + 0.5 * sin(n * 15 + r * 5)) ** 1.5 * smooth(1.7, 0.5, r) * 1.25;
  },
  // Marbled ink
  (x, y, t) => {
    const a = noise(x * 1.3 + 9, y * 1.3, t * 0.13), b = noise(x * 1.3, y * 1.3 + 9, t * 0.11 + 5);
    const n = noise(x * 0.9 + a * 2.4, y * 0.9 + b * 2.4, t * 0.06);
    const light = noise(x * 1.2 + 4, y * 1.2 + t * 0.05, 3);
    return smooth(0.1, 1, 0.5 + 0.5 * sin(n * 30)) * (0.55 + 0.75 * light);
  },
  // Blobs lit from the upper left
  (x, y, t) => {
    let f = 0, gx = 0, gy = 0;
    for (let i = 0; i < 7; i++) {
      const px = x - 0.95 * sin(t * (0.13 + i * 0.021) + i * 2.1), py = y - 0.62 * cos(t * (0.17 + i * 0.017) + i * 1.3);
      const d = px * px + py * py + 0.004, s = 0.045 + 0.012 * (i % 3);
      f += s / d; gx += px * s / (d * d); gy += py * s / (d * d);
    }
    if (f < 1) return 0.34 * f ** 3;
    const flat = 2.2 * (f - 1) ** 0.5 + 0.15, len = hypot(gx, gy) || 1;
    const slope = 1 / hypot(1, flat);
    return 0.1 + 1.1 * max(0, (0.6 * flat - 0.55 * gx / len - 0.6 * gy / len) * slope);
  },
  // Spiral tunnel
  (x, y, t) => {
    const r = hypot(x, y) + 0.001, a = atan2(y, x);
    const bend = noise(x * 1.5 + 5, y * 1.5, t * 0.1) * 2.4;
    const s = sin(4 * a + 6.5 * log(r) - t * 0.7 + bend);
    return smooth(-0.35, 1, s) * smooth(0.05, 0.75, r) * (0.75 + 0.4 * sin(a - 0.8));
  },
];

/* ---------- Drawing ---------- */
const canvas = document.getElementById("ascii");
const hero = canvas.parentElement;
const nextButton = document.getElementById("ascii-next");
const pauseButton = document.getElementById("ascii-pause");
const ctx = canvas.getContext("2d");
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => (v + 0.5) / 16);

let columns, rows, scale, centerX, centerY, room, sprites, ratio;
let clock = 0, last = 0, timer = 0, visible = true;
let playing = !matchMedia("(prefers-reduced-motion: reduce)").matches;

// Draw every character once in its color, then copy it from there
function makeSprites() {
  const style = getComputedStyle(canvas);
  sprites = document.createElement("canvas");
  sprites.width = 8 * CELL_W * ratio;
  sprites.height = CELL_H * ratio;
  const pen = sprites.getContext("2d");
  pen.scale(ratio, ratio);
  pen.font = FONT;
  pen.textAlign = "center";
  pen.textBaseline = "middle";
  TONES.forEach((pair, tone) => [...pair].forEach((char, i) => {
    pen.fillStyle = style.getPropertyValue(`--tone-${tone + 1}`);
    pen.fillText(char, (tone * 2 + i + 0.5) * CELL_W, CELL_H / 2 + 1);
  }));
}

// How much pattern each cell may show: none behind text, fading in around it
function makeRoom() {
  const box = hero.getBoundingClientRect();
  const text = [...hero.querySelectorAll("[data-clear]")].map((e) => e.getBoundingClientRect());
  room = new Float32Array(columns * rows);
  for (let j = 0; j < rows; j++) for (let i = 0; i < columns; i++) {
    const x = box.left + (i + 0.5) * CELL_W, y = box.top + (j + 0.5) * CELL_H;
    const ragged = 90 * noise(x / 70, y / 70, 1) - 45;   // so the clearing has no straight edges
    let open = smooth(0, 120, box.bottom - y + ragged);
    for (const r of text) {
      const d = hypot(max(r.left - x, 0, x - r.right), max(r.top - y, 0, y - r.bottom));
      open = min(open, smooth(12, 150, d + (d > 12 ? ragged : 0)));
    }
    room[j * columns + i] = open;
  }
}

function resize() {
  const width = hero.clientWidth, height = hero.clientHeight;
  ratio = min(2, devicePixelRatio || 1);
  columns = Math.ceil(width / CELL_W);
  rows = Math.ceil(height / CELL_H);
  canvas.width = columns * CELL_W * ratio;
  canvas.height = rows * CELL_H * ratio;
  canvas.style.width = columns * CELL_W + "px";
  canvas.style.height = rows * CELL_H + "px";
  const wide = width > 760;
  centerX = width * (wide ? 0.66 : 0.5);
  centerY = height * (wide ? 0.45 : 0.32);
  scale = wide ? height * 0.55 : width * 0.55;
  makeSprites();
  makeRoom();
  draw();
}

function draw() {
  const turn = clock / SECONDS_EACH, index = floor(turn);
  const now = PATTERNS[index % PATTERNS.length], next = PATTERNS[(index + 1) % PATTERNS.length];
  const change = clamp(((turn - index) * SECONDS_EACH - (SECONDS_EACH - DISSOLVE)) / DISSOLVE);
  const w = CELL_W * ratio, h = CELL_H * ratio;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  for (let j = 0; j < rows; j++) for (let i = 0; i < columns; i++) {
    const open = room[j * columns + i];
    if (open < 0.02) continue;
    const pattern = change > table[(i * 73 + j * 179) & 511] ? next : now;
    const light = clamp(pattern(((i + 0.5) * CELL_W - centerX) / scale, ((j + 0.5) * CELL_H - centerY) / scale, clock + 20)) * open;
    const level = light * 4.3 + BAYER[(j & 3) * 4 + (i & 3)] - 0.5;
    const tone = min(4, floor(level + 0.5));
    if (tone < 1) continue;
    const second = (i + j) & 1;
    ctx.drawImage(sprites, ((tone - 1) * 2 + second) * w, 0, w, h, i * w, j * h, w, h);
  }
}

/* ---------- Playing ---------- */
function tick() {
  const now = performance.now();
  clock += min((now - last) / 1000, 0.2);
  last = now;
  draw();
}

// Run only while playing and on screen
function update() {
  clearInterval(timer);
  pauseButton.textContent = playing ? "Pause" : "Play";
  if (playing && visible) {
    last = performance.now();
    timer = setInterval(tick, 1000 / FPS);
  }
}

pauseButton.addEventListener("click", () => { playing = !playing; update(); });
nextButton.addEventListener("click", () => {
  const nextTurn = (floor((clock + DISSOLVE) / SECONDS_EACH) + 1) * SECONDS_EACH;
  clock = playing ? nextTurn - DISSOLVE : nextTurn;
  draw();
});
nextButton.parentElement.hidden = false;
new ResizeObserver(resize).observe(hero);
new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; update(); }).observe(hero);
document.fonts.ready.then(resize);
update();
