/**
 * Generates crisp PNG launcher icons & splash screens for ARCXSTATION Android app
 * using pure Node.js + zlib (zero external image library dependencies).
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const CRC_TABLE = new Uint32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
  return c >>> 0;
});

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const t = Buffer.from(type, 'ascii');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([t, data])), 0);
  return Buffer.concat([len, t, data, crc]);
}

function writePNG(outPath, w, h, pixelFn) {
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) {
    const rowOff = y * (w * 4 + 1);
    raw[rowOff] = 0; // filter byte
    for (let x = 0; x < w; x++) {
      const [r, g, b, a] = pixelFn(x, y, w, h);
      const o = rowOff + 1 + x * 4;
      raw[o] = Math.max(0, Math.min(255, r | 0));
      raw[o + 1] = Math.max(0, Math.min(255, g | 0));
      raw[o + 2] = Math.max(0, Math.min(255, b | 0));
      raw[o + 3] = Math.max(0, Math.min(255, a | 0));
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const idat = zlib.deflateSync(raw, { level: 6 });
  const png = Buffer.concat([sig, pngChunk('IHDR', ihdr), pngChunk('IDAT', idat), pngChunk('IEND', Buffer.alloc(0))]);
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, png);
}

function renderReactor(x, y, w, h, radiusScale = 0.36, roundMask = false) {
  const cx = w * 0.5;
  const cy = h * 0.5;
  const minDim = Math.min(w, h);
  const dx = x - cx;
  const dy = y - cy;
  const dist = Math.hypot(dx, dy);
  const ang = Math.atan2(dy, dx);

  if (roundMask && dist > minDim * 0.49) return [0, 0, 0, 0];

  // Deep charcoal + cyan radial backdrop
  const bgT = Math.min(1, dist / (minDim * 0.72));
  let r = 10 * (1 - bgT) + 2 * bgT;
  let g = 34 * (1 - bgT) + 5 * bgT;
  let b = 62 * (1 - bgT) + 12 * bgT;

  const R = minDim * radiusScale;

  // Outer electric cyan/violet gradient ring
  if (Math.abs(dist - R) < R * 0.045) {
    const v = 0.5 + 0.5 * Math.sin(ang);
    r = v * 124;
    g = 229 * (1 - v) + 77 * v;
    b = 255;
  }

  // Segmented blue coil ring
  const seg = Math.cos(ang * 10);
  if (Math.abs(dist - R * 0.78) < R * 0.075 && seg > -0.15) {
    r = 35;
    g = 175;
    b = 255;
  }

  // Inner violet ring
  if (Math.abs(dist - R * 0.55) < R * 0.028) {
    r = 124;
    g = 96;
    b = 255;
  }

  // Glowing ARC core
  const coreNorm = dist / (R * 0.46);
  if (coreNorm < 1) {
    const glow = Math.pow(1 - coreNorm, 1.35);
    r = r + (245 - r) * glow;
    g = g + (252 - g) * glow;
    b = b + (255 - b) * glow;
  } else {
    const halo = Math.exp(-Math.pow((dist - R * 0.36) / (R * 0.25), 2)) * 0.42;
    r += 0 * halo;
    g += 229 * halo;
    b += 255 * halo;
  }

  return [r, g, b, 255];
}

// Web / PWA icons
writePNG('assets/icons/icon-192.png', 192, 192, (x, y, w, h) => renderReactor(x, y, w, h, 0.39, false));
writePNG('assets/icons/icon-512.png', 512, 512, (x, y, w, h) => renderReactor(x, y, w, h, 0.39, false));

// Android mipmap launcher icons (square + round)
const densities = [
  ['mipmap-mdpi', 48],
  ['mipmap-hdpi', 72],
  ['mipmap-xhdpi', 96],
  ['mipmap-xxhdpi', 144],
  ['mipmap-xxxhdpi', 192]
];
for (const [dir, sz] of densities) {
  writePNG(`android/app/src/main/res/${dir}/ic_launcher.png`, sz, sz, (x, y, w, h) => renderReactor(x, y, w, h, 0.40, false));
  writePNG(`android/app/src/main/res/${dir}/ic_launcher_round.png`, sz, sz, (x, y, w, h) => renderReactor(x, y, w, h, 0.38, true));
}

// Android splash image
writePNG('android/app/src/main/res/drawable/splash.png', 480, 800, (x, y, w, h) => renderReactor(x, y, w, h, 0.28, false));

console.log('Generated ARCXSTATION PNG launcher icons and splash screen.');
