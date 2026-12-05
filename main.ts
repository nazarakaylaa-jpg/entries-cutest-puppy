// Draw the Cutest Puppy — make.fun bounty
// u-aff-the-assassin-draw-the-cutest-puppy-7b1e50d8
//
// A pure-TypeScript procedural drawing: no canvas, no images, no network.
// Renders a big-eyed cartoon puppy (front-facing, sitting, tongue out, red
// bow, hearts) into a 1024x1024 PNG at /output/entry.png via a tiny
// supersampled software rasterizer + hand-rolled PNG encoder.
// Deterministic: fixed seed, no time/randomness from the environment.

import { mkdirSync, writeFileSync } from "node:fs";
import { deflateSync } from "node:zlib";

const W = 1024;
const H = 1024;
const SS = 2; // supersample factor for smooth edges
const SW = W * SS;
const SH = H * SS;

type RGBA = [number, number, number, number];
const buf = new Uint8ClampedArray(SW * SH * 4);

// ---------- deterministic PRNG ----------
let seed = 20261206;
function rnd(): number {
  seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

// ---------- low-level pixel ops ----------
function idx(x: number, y: number): number { return (y * SW + x) * 4; }

function blend(x: number, y: number, r: number, g: number, b: number, a: number): void {
  if (x < 0 || y < 0 || x >= SW || y >= SH || a <= 0) return;
  const i = idx(x, y);
  const sa = a / 255;
  const da = 1 - sa;
  buf[i] = Math.round(r * sa + buf[i] * da);
  buf[i + 1] = Math.round(g * sa + buf[i + 1] * da);
  buf[i + 2] = Math.round(b * sa + buf[i + 2] * da);
  buf[i + 3] = 255;
}

function hex(c: string): RGBA {
  const n = parseInt(c.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255, 255];
}

function lerp(a: number, b: number, t: number): number { return a + (b - a) * t; }
function mix(c1: RGBA, c2: RGBA, t: number): RGBA {
  return [lerp(c1[0], c2[0], t), lerp(c1[1], c2[1], t), lerp(c1[2], c2[2], t), 255];
}

// ---------- shapes (coords in final 1024 space, scaled by SS) ----------
function ellipse(cx: number, cy: number, rx: number, ry: number, col: RGBA, rot = 0): void {
  const c = Math.cos(rot), s = Math.sin(rot);
  const x0 = Math.max(0, Math.floor((cx - rx - ry) * SS));
  const x1 = Math.min(SW - 1, Math.ceil((cx + rx + ry) * SS));
  const y0 = Math.max(0, Math.floor((cy - rx - ry) * SS));
  const y1 = Math.min(SH - 1, Math.ceil((cy + rx + ry) * SS));
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const px = (x + 0.5) / SS - cx, py = (y + 0.5) / SS - cy;
      const u = px * c + py * s, v = -px * s + py * c;
      const d = (u * u) / (rx * rx) + (v * v) / (ry * ry);
      if (d <= 1) {
        // soft edge over ~1 final pixel
        const edge = Math.max(0, Math.min(1, (1 - Math.sqrt(d)) * SS * 2 + 0.5));
        blend(x, y, col[0], col[1], col[2], col[3] * Math.min(1, edge));
      }
    }
  }
}

function circle(cx: number, cy: number, r: number, col: RGBA): void {
  ellipse(cx, cy, r, r, col);
}

function poly(points: [number, number][], col: RGBA): void {
  // scanline fill
  let minY = Infinity, maxY = -Infinity, minX = Infinity, maxX = -Infinity;
  for (const [x, y] of points) {
    minX = Math.min(minX, x); maxX = Math.max(maxX, x);
    minY = Math.min(minY, y); maxY = Math.max(maxY, y);
  }
  for (let yy = Math.floor(minY * SS); yy <= Math.ceil(maxY * SS); yy++) {
    const y = (yy + 0.5) / SS;
    const xs: number[] = [];
    for (let i = 0; i < points.length; i++) {
      const [x1, y1] = points[i];
      const [x2, y2] = points[(i + 1) % points.length];
      if ((y1 <= y && y2 > y) || (y2 <= y && y1 > y)) {
        xs.push(x1 + ((y - y1) / (y2 - y1)) * (x2 - x1));
      }
    }
    xs.sort((a, b) => a - b);
    for (let k = 0; k + 1 < xs.length; k += 2) {
      for (let xx = Math.floor(xs[k] * SS); xx <= Math.ceil(xs[k + 1] * SS); xx++) {
        blend(xx, yy, col[0], col[1], col[2], col[3]);
      }
    }
  }
}

function thickLine(x1: number, y1: number, x2: number, y2: number, w: number, col: RGBA): void {
  const dx = x2 - x1, dy = y2 - y1;
  const len = Math.hypot(dx, dy) || 1;
  const steps = Math.ceil(len * SS);
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    circle(x1 + dx * t, y1 + dy * t, w / 2, col);
  }
}

function heart(cx: number, cy: number, s: number, col: RGBA, rot = 0): void {
  // two circles + triangle
  const c = Math.cos(rot), sn = Math.sin(rot);
  const rotPt = (x: number, y: number): [number, number] => {
    const dx = x - cx, dy = y - cy;
    return [cx + dx * c - dy * sn, cy + dx * sn + dy * c];
  };
  const [lx, ly] = rotPt(cx - s * 0.38, cy - s * 0.22);
  const [rx, ry] = rotPt(cx + s * 0.38, cy - s * 0.22);
  circle(lx, ly, s * 0.42, col);
  circle(rx, ry, s * 0.42, col);
  poly([rotPt(cx - s * 0.78, cy - s * 0.05), rotPt(cx + s * 0.78, cy - s * 0.05), rotPt(cx, cy + s * 0.85)], col);
}

function sparkle(cx: number, cy: number, r: number, col: RGBA): void {
  poly([[cx, cy - r], [cx + r * 0.28, cy - r * 0.28], [cx + r, cy], [cx + r * 0.28, cy + r * 0.28],
        [cx, cy + r], [cx - r * 0.28, cy + r * 0.28], [cx - r, cy], [cx - r * 0.28, cy - r * 0.28]], col);
}

// ---------- palette ----------
const CREAM = hex("#fff6e8");
const CREAM_D = hex("#f7e3c8");
const CARAMEL = hex("#d99a55");
const CARAMEL_D = hex("#b97a38");
const BROWN = hex("#5b3a29");
const DARK = hex("#2e1d16");
const PINK = hex("#ffb3c6");
const PINK_D = hex("#ff8fab");
const ROSE = hex("#ff6b9d");
const WHITE = hex("#ffffff");
const TONGUE = hex("#ff9ebb");
const SKY_TOP = hex("#ffe9d6");
const SKY_BOT = hex("#ffd9e8");
const GRASS = hex("#bfe3b4");
const GRASS_D = hex("#9ed19a");

// ---------- background: warm gradient + dots + glow ----------
for (let y = 0; y < SH; y++) {
  const t = y / SH;
  const col = mix(SKY_TOP, SKY_BOT, t * t * 0.9 + t * 0.1);
  for (let x = 0; x < SW; x++) {
    const i = idx(x, y);
    buf[i] = col[0]; buf[i + 1] = col[1]; buf[i + 2] = col[2]; buf[i + 3] = 255;
  }
}
// soft sun glow top-left
for (let i = 0; i < 9000; i++) {
  const a = rnd() * Math.PI * 2, r = Math.pow(rnd(), 0.5) * 260;
  const x = 150 + Math.cos(a) * r, y = 130 + Math.sin(a) * r;
  circle(x, y, 2 + rnd() * 5, [255, 250, 220, 10 + rnd() * 14]);
}
// pastel polka dots
for (let i = 0; i < 46; i++) {
  const x = 30 + rnd() * 964, y = 30 + rnd() * 900;
  const r = 4 + rnd() * 12;
  const cols: RGBA[] = [hex("#ffd6e0"), hex("#ffe9a8"), hex("#cfe8ff"), hex("#d8f3c8")];
  circle(x, y, r, [...cols[Math.floor(rnd() * cols.length)], 55]);
}
// grass hill at bottom
ellipse(512, 1095, 900, 175, hex("#cdeec6"));
ellipse(512, 1115, 900, 160, hex("#bfe6b6"));

// floating hearts (background, soft)
heart(150, 210, 26, [...PINK, 150]);
heart(880, 170, 20, [...PINK, 130]);
heart(905, 330, 15, [...ROSE, 110]);
heart(120, 420, 16, [...ROSE, 100]);
heart(845, 520, 13, [...PINK, 120]);
sparkle(200, 120, 12, [255, 255, 255, 200]);
sparkle(830, 90, 10, [255, 255, 255, 200]);
sparkle(940, 430, 9, [255, 255, 255, 190]);
sparkle(90, 620, 10, [255, 255, 255, 180]);

// soft rug ellipse under puppy
ellipse(512, 905, 330, 62, hex("#ffd9e2"));
ellipse(512, 905, 300, 50, hex("#ffe9ef"));

// ---------- puppy ----------
// tail (behind body, right side, wagging up) — clear curl with cream tip
ellipse(745, 790, 78, 38, CARAMEL, -0.6);
ellipse(762, 748, 52, 28, CARAMEL, -0.6);
circle(782, 712, 30, CREAM);
circle(782, 712, 20, hex("#fffdf6"));

// body (sitting, fluffy) — soft tan outline first for definition
ellipse(512, 760, 222, 192, hex("#ecd3ae"));
ellipse(512, 760, 215, 185, CREAM);
ellipse(512, 805, 175, 130, [...CREAM_D, 110]); // soft belly shading, no hard edge
ellipse(512, 790, 150, 120, CREAM);   // chest fluff
// fluffy chest tufts
circle(455, 700, 34, CREAM);
circle(512, 685, 38, CREAM);
circle(570, 700, 34, CREAM);
circle(480, 665, 26, CREAM);
circle(545, 665, 26, CREAM);

// back paws / haunches
ellipse(360, 880, 62, 42, CREAM);
ellipse(664, 880, 62, 42, CREAM);
ellipse(360, 885, 46, 30, CREAM_D);
ellipse(664, 885, 46, 30, CREAM_D);

// front paws
ellipse(440, 895, 52, 40, CREAM);
ellipse(584, 895, 52, 40, CREAM);
ellipse(440, 900, 40, 28, CREAM_D);
ellipse(584, 900, 40, 28, CREAM_D);
// toe lines
thickLine(428, 878, 428, 908, 4, CARAMEL_D);
thickLine(452, 878, 452, 908, 4, CARAMEL_D);
thickLine(572, 878, 572, 908, 4, CARAMEL_D);
thickLine(596, 878, 596, 908, 4, CARAMEL_D);

// ears (floppy, behind head, caramel) — big and drooping past the head
ellipse(292, 440, 72, 148, CARAMEL, 0.38);
ellipse(292, 462, 50, 112, CARAMEL_D, 0.38);
ellipse(292, 480, 30, 70, hex("#e8b478"), 0.38);
ellipse(732, 440, 72, 148, CARAMEL, -0.38);
ellipse(732, 462, 50, 112, CARAMEL_D, -0.38);
ellipse(732, 480, 30, 70, hex("#e8b478"), -0.38);

// head — soft tan outline first for definition
ellipse(512, 470, 242, 212, hex("#ecd3ae"));
ellipse(512, 470, 235, 205, CREAM);
// caramel patch over right eye (viewer's left) + ear base blend
ellipse(400, 400, 105, 88, CARAMEL);
ellipse(400, 400, 88, 72, CARAMEL);
// small caramel spot on top
ellipse(620, 330, 55, 34, CARAMEL);

// pink collar with a gold heart tag (drawn before the muzzle so the
// tongue stays on top of it)
ellipse(512, 648, 168, 56, ROSE);
ellipse(512, 622, 168, 56, CREAM);
circle(512, 692, 10, hex("#ffd23f"));
heart(512, 708, 20, hex("#ffd23f"));

// muzzle
ellipse(512, 560, 118, 82, hex("#fffdf6"));
ellipse(512, 575, 92, 58, hex("#fffdf6"));

// nose
ellipse(512, 530, 34, 24, hex("#3a2320"));
ellipse(512, 524, 20, 12, hex("#6b4a3f")); // nose shine
// mouth + tongue
thickLine(512, 552, 512, 578, 5, BROWN);
poly([[470, 578], [554, 578], [512, 606]], hex("#fffdf6")); // chin fold shadow skip
// tongue sticking out, happy
ellipse(512, 610, 34, 40, TONGUE);
ellipse(512, 600, 26, 26, TONGUE);
thickLine(512, 596, 512, 632, 4, hex("#e87a9b"));
// mouth curves
thickLine(478, 560, 512, 580, 5, BROWN);
thickLine(546, 560, 512, 580, 5, BROWN);

// eyes — huge, glossy, slightly tilted for maximum aww
// left eye (viewer's left, inside caramel patch)
ellipse(415, 465, 52, 62, WHITE);
ellipse(415, 468, 44, 54, hex("#4a2c1e"));
ellipse(415, 470, 34, 44, DARK);
circle(400, 448, 14, WHITE);
circle(430, 488, 7, hex("#ffffff"));
// right eye
ellipse(609, 465, 52, 62, WHITE);
ellipse(609, 468, 44, 54, hex("#4a2c1e"));
ellipse(609, 470, 34, 44, DARK);
circle(594, 448, 14, WHITE);
circle(624, 488, 7, hex("#ffffff"));
// eyelashes
thickLine(372, 415, 356, 398, 5, BROWN);
thickLine(388, 408, 376, 388, 5, BROWN);
thickLine(652, 415, 668, 398, 5, BROWN);
thickLine(636, 408, 648, 388, 5, BROWN);
// happy eye arcs (lower lids)
thickLine(380, 512, 415, 524, 4, CARAMEL_D);
thickLine(644, 512, 609, 524, 4, CARAMEL_D);

// blush cheeks
ellipse(345, 545, 34, 22, [...PINK_D, 170]);
ellipse(679, 545, 34, 22, [...PINK_D, 170]);

// forehead tuft — single caramel cowlick poking up from the head
ellipse(512, 288, 22, 30, CARAMEL, 0.15);
ellipse(512, 298, 18, 22, CREAM, 0.15);

// red bow on left ear (viewer's right)
const BOW = hex("#e63950");
const BOW_D = hex("#c22540");
poly([[700, 330], [742, 300], [742, 360]], BOW);
poly([[700, 330], [658, 300], [658, 360]], BOW);
circle(700, 330, 16, BOW_D);
circle(700, 330, 9, BOW);

// daisy flower near front paw
thickLine(300, 905, 300, 850, 5, hex("#5da85a"));
for (let k = 0; k < 6; k++) {
  const a = (k / 6) * Math.PI * 2;
  ellipse(300 + Math.cos(a) * 16, 838 + Math.sin(a) * 16, 12, 12, WHITE);
}
circle(300, 838, 11, hex("#ffd23f"));

// foreground hearts near puppy
heart(205, 700, 22, ROSE);
heart(830, 690, 18, PINK_D);
heart(175, 830, 14, [...ROSE, 200]);
sparkle(250, 300, 11, [255, 255, 255, 220]);
sparkle(780, 260, 10, [255, 255, 255, 220]);

// ---------- downsample to 1024x1024 ----------
const out = Buffer.alloc(W * H * 4);
for (let y = 0; y < H; y++) {
  for (let x = 0; x < W; x++) {
    let r = 0, g = 0, b = 0, a = 0;
    for (let sy = 0; sy < SS; sy++) {
      for (let sx = 0; sx < SS; sx++) {
        const i = idx(x * SS + sx, y * SS + sy);
        r += buf[i]; g += buf[i + 1]; b += buf[i + 2]; a += buf[i + 3];
      }
    }
    const o = (y * W + x) * 4, n = SS * SS;
    out[o] = Math.round(r / n); out[o + 1] = Math.round(g / n);
    out[o + 2] = Math.round(b / n); out[o + 3] = Math.round(a / n);
  }
}

// ---------- PNG encode (filter 0, zlib level 9) ----------
function crc32(data: Buffer): number {
  let table = (crc32 as unknown as { t?: Int32Array }).t;
  if (!table) {
    table = new Int32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      table[n] = c;
    }
    (crc32 as unknown as { t: Int32Array }).t = table;
  }
  let c = 0xffffffff;
  for (let i = 0; i < data.length; i++) c = table[(c ^ data[i]) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
const ihdr = Buffer.alloc(13);
ihdr.writeUInt32BE(W, 0); ihdr.writeUInt32BE(H, 4);
ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
const raw = Buffer.alloc(H * (1 + W * 4));
for (let y = 0; y < H; y++) {
  raw[y * (1 + W * 4)] = 0;
  out.copy(raw, y * (1 + W * 4) + 1, y * W * 4, (y + 1) * W * 4);
}
const png = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  chunk("IHDR", ihdr),
  chunk("IDAT", deflateSync(raw, { level: 9 })),
  chunk("IEND", Buffer.alloc(0)),
]);

const outDir = process.env.MAKEFUN_OUTPUT_DIR ?? "/output";
mkdirSync(outDir, { recursive: true });
writeFileSync(`${outDir}/entry.png`, png);
console.log(`wrote ${outDir}/entry.png (${png.length} bytes)`);
