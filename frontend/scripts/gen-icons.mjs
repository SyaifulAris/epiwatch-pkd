// Generates the PWA PNG icons (no dependencies) so binary files need not be committed.
import { deflateSync } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';

const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc = (buf) => { let c = 0xffffffff; for (const b of buf) c = crcTable[(c ^ b) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const chunk = (type, data) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type), data]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([len, td, c]); };

const PTS = [[96, 276], [176, 276], [212, 196], [256, 340], [300, 152], [336, 276], [416, 276]];
function segDist(px, py, [ax, ay], [bx, by]) { const dx = bx - ax, dy = by - ay; const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy))); return Math.hypot(px - ax - t * dx, py - ay - t * dy); }
function sample(x, y, opaque) { // coordinates in 512 space -> [r,g,b,a]
  const r = opaque ? 0 : 112;
  const cx = Math.min(Math.max(x, r), 512 - r), cy = Math.min(Math.max(y, r), 512 - r);
  if (r && Math.hypot(x - cx, y - cy) > r) return [0, 0, 0, 0];
  let col = [11, 37, 69];
  if (Math.abs(Math.hypot(x - 256, y - 256) - 168) <= 10) col = [122, 214, 204];
  for (let i = 0; i < PTS.length - 1; i++) if (segDist(x, y, PTS[i], PTS[i + 1]) <= 15) { col = [255, 255, 255]; break; }
  return [...col, 255];
}
function png(size, opaque) {
  const SS = 3, raw = Buffer.alloc(size * (size * 4 + 1));
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0;
    for (let x = 0; x < size; x++) {
      const acc = [0, 0, 0, 0];
      for (let i = 0; i < SS; i++) for (let j = 0; j < SS; j++) {
        const s = sample(((x + (i + 0.5) / SS) * 512) / size, ((y + (j + 0.5) / SS) * 512) / size, opaque);
        acc[0] += s[0] * s[3]; acc[1] += s[1] * s[3]; acc[2] += s[2] * s[3]; acc[3] += s[3];
      }
      const o = y * (size * 4 + 1) + 1 + x * 4, a = acc[3];
      raw[o] = a ? Math.round(acc[0] / a) : 0; raw[o + 1] = a ? Math.round(acc[1] / a) : 0; raw[o + 2] = a ? Math.round(acc[2] / a) : 0; raw[o + 3] = Math.round(a / (SS * SS));
    }
  }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4); ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}
mkdirSync('public/icons', { recursive: true });
writeFileSync('public/icons/icon-192.png', png(192, false));
writeFileSync('public/icons/icon-512.png', png(512, false));
writeFileSync('public/icons/apple-touch-icon.png', png(180, true));
console.log('PWA icons generated');
