// Dithered ASCII patterns behind every page: faded everywhere, except full strength behind the home page's header.
// Each pattern is a function that returns a brightness from 0 to 1 for a point and a time.
// Ordered dithering turns that brightness into four tones, and each tone has its own characters.
// The tone colors are --tone-1 to --tone-4 in css/style.css.

const CELL_W = 8, CELL_H = 12;          // pixels per character
const FONT = '700 13px ui-monospace, "SF Mono", Menlo, Consolas, "Liberation Mono", monospace';
const TONES = [".:", "+x", "xX", "#@"]; // characters for each tone, dark to light
const FPS = 15;
const SECONDS_EACH = 14;                // time on each pattern
const DISSOLVE = 2;                     // seconds to change from one to the next
const FAINT = 0.2;                      // opacity of the patterns outside the home header (0 to 1)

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
// The canvas is fixed to the window. The patterns stay put while the page scrolls over them,
// and the home header's bright, text-clearing mask moves with the header. Other pages have no .hero or buttons.
const canvas = document.getElementById("ascii");
const hero = document.querySelector(".hero");
const nextButton = document.getElementById("ascii-next");
const pauseButton = document.getElementById("ascii-pause");
const ctx = canvas.getContext("2d");
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => (v + 0.5) / 16);

let columns, rows, scale, centerX, centerY, sprites, ratio;
let room, glow, roomRows;               // header mask: how much pattern each cell may show, and how bright
let lights;                             // pattern brightness of every cell on screen
let clock = 0, last = 0, timer = 0, pending = false;
let playing = !matchMedia("(prefers-reduced-motion: reduce)").matches;

// Carry the pattern's time and the visitor's pause choice from page to page
function restore() {
  try {
    clock = Number(sessionStorage.getItem("ascii-clock")) || 0;
    const choice = sessionStorage.getItem("ascii-playing");
    if (choice) playing = choice === "yes";
  } catch {}   // storage can be blocked; the pattern then starts fresh on each page
}
function remember(key, value) {
  try { sessionStorage.setItem(key, value); } catch {}
}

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
    canvas.style.color = `var(--tone-${tone + 1})`;   // read back as color, so light-dark() is resolved
    pen.fillStyle = style.color;
    pen.fillText(char, (tone * 2 + i + 0.5) * CELL_W, CELL_H / 2 + 1);
  }));
}

// The header's mask, measured from its top left corner.
// room: none behind text, fading in around it. glow: full brightness in the header, fading to FAINT below it.
function makeRoom() {
  const box = hero.getBoundingClientRect();
  const text = [...hero.querySelectorAll("[data-clear]")].map((e) => {
    const r = e.getBoundingClientRect();
    return { left: r.left - box.left, right: r.right - box.left, top: r.top - box.top, bottom: r.bottom - box.top };
  });
  roomRows = Math.ceil((box.height + 60) / CELL_H);
  room = new Float32Array(columns * roomRows);
  glow = new Float32Array(columns * roomRows);
  for (let j = 0; j < roomRows; j++) for (let i = 0; i < columns; i++) {
    const x = (i + 0.5) * CELL_W, y = (j + 0.5) * CELL_H;
    const ragged = 90 * noise(x / 70, y / 70, 1) - 45;   // so the clearing has no straight edges
    let open = 1;
    for (const r of text) {
      const d = hypot(max(r.left - x, 0, x - r.right), max(r.top - y, 0, y - r.bottom));
      open = min(open, smooth(12, 150, d + (d > 12 ? ragged : 0)));
    }
    room[j * columns + i] = open;
    glow[j * columns + i] = FAINT + (1 - FAINT) * smooth(0, 120, box.height - y + ragged);
  }
}

function resize() {
  const width = document.documentElement.clientWidth, height = innerHeight;
  ratio = min(2, devicePixelRatio || 1);
  columns = Math.ceil(width / CELL_W);
  rows = Math.ceil(height / CELL_H);
  canvas.width = columns * CELL_W * ratio;
  canvas.height = rows * CELL_H * ratio;
  canvas.style.width = columns * CELL_W + "px";
  canvas.style.height = rows * CELL_H + "px";
  // Placed by the home header's size. Other pages use the size it would have, so the pattern stays put between pages.
  const heroW = width, heroH = hero ? hero.clientHeight : min(860, max(400, height * 0.9));
  const wide = heroW > 760;
  centerX = heroW * (wide ? 0.66 : 0.5);
  centerY = heroH * (wide ? 0.45 : 0.32);
  scale = wide ? heroH * 0.55 : heroW * 0.55;
  lights = new Float32Array(columns * rows);
  makeSprites();
  if (hero) makeRoom();
  shade();
  paint();
}

// Work out each cell's pattern brightness for the current time
function shade() {
  const turn = clock / SECONDS_EACH, index = floor(turn);
  const now = PATTERNS[index % PATTERNS.length], next = PATTERNS[(index + 1) % PATTERNS.length];
  const change = clamp(((turn - index) * SECONDS_EACH - (SECONDS_EACH - DISSOLVE)) / DISSOLVE);
  for (let j = 0; j < rows; j++) for (let i = 0; i < columns; i++) {
    const pattern = change > table[(i * 73 + j * 179) & 511] ? next : now;
    lights[j * columns + i] = clamp(pattern(((i + 0.5) * CELL_W - centerX) / scale, ((j + 0.5) * CELL_H - centerY) / scale, clock + 20));
  }
}

// Turn brightness into characters, with the header's mask wherever the header is on screen
function paint() {
  pending = false;
  const w = CELL_W * ratio, h = CELL_H * ratio;
  const heroTop = hero ? hero.getBoundingClientRect().top : 0;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  let alpha = -1;
  for (let j = 0; j < rows; j++) {
    const k = floor(((j + 0.5) * CELL_H - heroTop) / CELL_H);   // row of the header's mask
    const inHero = hero && k >= 0 && k < roomRows;
    for (let i = 0; i < columns; i++) {
      const open = inHero ? room[k * columns + i] : 1;
      if (open < 0.02) continue;
      const light = lights[j * columns + i] * open;
      const level = light * 4.3 + BAYER[(j & 3) * 4 + (i & 3)] - 0.5;
      const tone = min(4, floor(level + 0.5));
      if (tone < 1) continue;
      const a = inHero ? glow[k * columns + i] : FAINT;
      if (a !== alpha) ctx.globalAlpha = alpha = a;
      const second = (i + j) & 1;
      ctx.drawImage(sprites, ((tone - 1) * 2 + second) * w, 0, w, h, i * w, j * h, w, h);
    }
  }
  ctx.globalAlpha = 1;
}

/* ---------- Playing ---------- */
function tick() {
  const now = performance.now();
  clock += min((now - last) / 1000, 0.2);
  last = now;
  shade();
  paint();
}

// Run only while playing and while the tab is showing
function update() {
  clearInterval(timer);
  if (pauseButton) pauseButton.textContent = playing ? "Pause" : "Play";
  if (playing && !document.hidden) {
    last = performance.now();
    timer = setInterval(tick, 1000 / FPS);
  }
}

if (hero) {
  pauseButton.addEventListener("click", () => {
    playing = !playing;
    remember("ascii-playing", playing ? "yes" : "no");
    update();
  });
  nextButton.addEventListener("click", () => {
    const nextTurn = (floor((clock + DISSOLVE) / SECONDS_EACH) + 1) * SECONDS_EACH;
    clock = playing ? nextTurn - DISSOLVE : nextTurn;
    shade();
    paint();
  });
  nextButton.parentElement.hidden = false;
  // Repaint on scroll so the header's mask follows the header smoothly
  addEventListener("scroll", () => { if (!pending) { pending = true; requestAnimationFrame(paint); } }, { passive: true });
  new ResizeObserver(resize).observe(hero);
}
addEventListener("resize", resize);
matchMedia("(prefers-color-scheme: dark)").addEventListener("change", resize);
document.addEventListener("visibilitychange", update);
addEventListener("pagehide", () => remember("ascii-clock", clock));
// Coming back with the browser's back button can show a stored copy of the page, so catch it up
addEventListener("pageshow", (event) => { if (event.persisted) { restore(); resize(); update(); } });
document.fonts.ready.then(resize);
restore();
resize();
update();
