// Generates the extension's PNG icons without any image dependencies:
// a violet→indigo rounded square with a white check, rasterised from
// signed-distance functions and written with Node's zlib.
import { deflateSync } from 'node:zlib';
import { writeFileSync, mkdirSync } from 'node:fs';

const SIZES = [16, 32, 48, 128];
const OUT = new URL('../public/icon/', import.meta.url);

function crc32(buf) {
  let c,
    crc = 0xffffffff;
  for (let n = 0; n < buf.length; n++) {
    c = (crc ^ buf[n]) & 0xff;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    crc = (crc >>> 8) ^ c;
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}

function png(size, rgba) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0;
    rgba.copy(raw, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4);
  }
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

const sdRoundRect = (px, py, half, r) => {
  const qx = Math.abs(px) - half + r;
  const qy = Math.abs(py) - half + r;
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r;
};
const sdSegment = (px, py, ax, ay, bx, by) => {
  const pax = px - ax,
    pay = py - ay,
    bax = bx - ax,
    bay = by - ay;
  const h = Math.max(0, Math.min(1, (pax * bax + pay * bay) / (bax * bax + bay * bay)));
  return Math.hypot(pax - bax * h, pay - bay * h);
};
const cover = (d, aa) => Math.max(0, Math.min(1, 0.5 - d / aa));

mkdirSync(OUT, { recursive: true });
for (const size of SIZES) {
  const buf = Buffer.alloc(size * size * 4);
  const aa = 2 / size; // one pixel in normalised units (-1..1)
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = ((x + 0.5) / size) * 2 - 1;
      const v = ((y + 0.5) / size) * 2 - 1;
      const bg = cover(sdRoundRect(u, v, 0.94, 0.42), aa);
      // Diagonal gradient: violet (top-left) → indigo/blue (bottom-right)
      const t = (u + v + 2) / 4;
      let r = 139 + (79 - 139) * t,
        g = 92 + (70 - 92) * t,
        b = 246 + (229 - 246) * t;
      const stroke = size <= 16 ? 0.17 : 0.13;
      const d = Math.min(
        sdSegment(u, v, -0.42, 0.02, -0.12, 0.32),
        sdSegment(u, v, -0.12, 0.32, 0.44, -0.3),
      );
      const check = cover(d - stroke, aa);
      r = r + (255 - r) * check;
      g = g + (255 - g) * check;
      b = b + (255 - b) * check;
      const i = (y * size + x) * 4;
      buf[i] = r;
      buf[i + 1] = g;
      buf[i + 2] = b;
      buf[i + 3] = Math.round(bg * 255);
    }
  }
  writeFileSync(new URL(`${size}.png`, OUT), png(size, buf));
}
console.log(`Wrote icons: ${SIZES.join(', ')}`);
