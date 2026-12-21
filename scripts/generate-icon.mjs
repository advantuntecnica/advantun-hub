import fs from 'fs';
import path from 'path';
import zlib from 'zlib';

const SIZE = 256;
const pixels = Buffer.alloc(SIZE * SIZE * 4);

function blendPixel(x, y, r, g, b, a) {
  if (x < 0 || y < 0 || x >= SIZE || y >= SIZE || a <= 0) return;
  const idx = (y * SIZE + x) * 4;
  const srcA = Math.min(1, a / 255);
  const dstA = pixels[idx + 3] / 255;
  const outA = srcA + dstA * (1 - srcA);
  if (outA <= 0) return;
  pixels[idx] = Math.round((r * srcA + pixels[idx] * dstA * (1 - srcA)) / outA);
  pixels[idx + 1] = Math.round((g * srcA + pixels[idx + 1] * dstA * (1 - srcA)) / outA);
  pixels[idx + 2] = Math.round((b * srcA + pixels[idx + 2] * dstA * (1 - srcA)) / outA);
  pixels[idx + 3] = Math.round(outA * 255);
}

function sdfRoundedRect(px, py, cx, cy, hw, hh, radius) {
  const dx = Math.abs(px - cx) - (hw - radius);
  const dy = Math.abs(py - cy) - (hh - radius);
  const out = Math.hypot(Math.max(dx, 0), Math.max(dy, 0));
  const inside = Math.min(Math.max(dx, dy), 0);
  return out + inside - radius;
}

function distToSegment(px, py, x1, y1, x2, y2) {
  const vx = x2 - x1;
  const vy = y2 - y1;
  const wx = px - x1;
  const wy = py - y1;
  const c1 = vx * wx + vy * wy;
  if (c1 <= 0) return Math.hypot(px - x1, py - y1);
  const c2 = vx * vx + vy * vy;
  if (c2 <= c1) return Math.hypot(px - x2, py - y2);
  const b = c1 / c2;
  return Math.hypot(px - (x1 + b * vx), py - (y1 + b * vy));
}

// 1. Draw rounded square Windows 11 Fluent gradient background
for (let y = 0; y < SIZE; y++) {
  for (let x = 0; x < SIZE; x++) {
    const d = sdfRoundedRect(x + 0.5, y + 0.5, 128, 128, 114, 114, 48);
    if (d < 1.5) {
      const alpha = Math.max(0, Math.min(1, 0.75 - d * 0.75));
      const t = (x * 0.6 + y * 0.8) / (SIZE * 1.4);
      // Deep slate-blue to vibrant sky-cyan gradient
      const r = Math.round(14 + (6 - 14) * t + Math.max(0, 1 - t * 2) * 10);
      const g = Math.round(165 * (1 - t * 0.48) + 45 * t);
      const b = Math.round(233 * (1 - t * 0.15) + 190 * t);

      // Subtle inner top highlight
      const topGlow = Math.max(0, 1 - y / 90) * 0.18;
      const rr = Math.min(255, Math.round(r + 255 * topGlow));
      const gg = Math.min(255, Math.round(g + 255 * topGlow));
      const bb = Math.min(255, Math.round(b + 255 * topGlow));

      blendPixel(x, y, rr, gg, bb, Math.round(alpha * 255));
    }
  }
}

// 2. Draw crisp network hub topology emblem (central hub + 4 connected satellite nodes)
const center = { x: 128, y: 128, r: 26 };
const nodes = [
  { x: 76, y: 80, r: 15 },
  { x: 180, y: 80, r: 15 },
  { x: 76, y: 176, r: 15 },
  { x: 180, y: 176, r: 15 },
];

for (let y = 0; y < SIZE; y++) {
  for (let x = 0; x < SIZE; x++) {
    const px = x + 0.5;
    const py = y + 0.5;

    // Connecting lines
    for (const n of nodes) {
      const dist = distToSegment(px, py, center.x, center.y, n.x, n.y);
      if (dist < 7.5) {
        const a = Math.max(0, Math.min(1, (7.5 - dist) / 2.0));
        blendPixel(x, y, 255, 255, 255, Math.round(a * 215));
      }
    }

    // Outer subtle ring
    const ringDist = Math.abs(Math.hypot(px - center.x, py - center.y) - 66);
    if (ringDist < 3.5) {
      const a = Math.max(0, Math.min(1, (3.5 - ringDist) / 1.8));
      blendPixel(x, y, 255, 255, 255, Math.round(a * 65));
    }
  }
}

// Nodes & center hub
for (let y = 0; y < SIZE; y++) {
  for (let x = 0; x < SIZE; x++) {
    const px = x + 0.5;
    const py = y + 0.5;

    for (const n of nodes) {
      const d = Math.hypot(px - n.x, py - n.y) - n.r;
      if (d < 1.5) {
        const a = Math.max(0, Math.min(1, 0.75 - d * 0.75));
        blendPixel(x, y, 255, 255, 255, Math.round(a * 255));
      }
    }

    const dc = Math.hypot(px - center.x, py - center.y) - center.r;
    if (dc < 1.5) {
      const a = Math.max(0, Math.min(1, 0.75 - dc * 0.75));
      blendPixel(x, y, 255, 255, 255, Math.round(a * 255));
    }
    const inner = Math.hypot(px - center.x, py - center.y) - 10;
    if (inner < 1.5) {
      const a = Math.max(0, Math.min(1, 0.75 - inner * 0.75));
      blendPixel(x, y, 14, 116, 200, Math.round(a * 255));
    }
  }
}

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) {
      c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function encodePng(width, height, rgba) {
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (width * 4 + 1)] = 0; // filter none
    rgba.copy(raw, y * (width * 4 + 1) + 1, y * width * 4, (y + 1) * width * 4);
  }
  const compressed = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([sig, pngChunk('IHDR', ihdr), pngChunk('IDAT', compressed), pngChunk('IEND', Buffer.alloc(0))]);
}

function wrapPngAsIco(pngBuffer) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0); // reserved
  header.writeUInt16LE(1, 2); // icon type
  header.writeUInt16LE(1, 4); // 1 image

  const entry = Buffer.alloc(16);
  entry[0] = 0; // 256px width
  entry[1] = 0; // 256px height
  entry[2] = 0; // color palette
  entry[3] = 0; // reserved
  entry.writeUInt16LE(1, 4); // color planes
  entry.writeUInt16LE(32, 6); // bpp
  entry.writeUInt32LE(pngBuffer.length, 8); // byte size
  entry.writeUInt32LE(22, 12); // offset (6 + 16)

  return Buffer.concat([header, entry, pngBuffer]);
}

const assetsDir = path.resolve(process.cwd(), 'assets');
fs.mkdirSync(assetsDir, { recursive: true });

const png = encodePng(SIZE, SIZE, pixels);
const ico = wrapPngAsIco(png);

fs.writeFileSync(path.join(assetsDir, 'icon.png'), png);
fs.writeFileSync(path.join(assetsDir, 'icon.ico'), ico);
console.log('Generated assets/icon.png and assets/icon.ico successfully.');
