// Genera los iconos de la PWA (PNG) sin dependencias: `npm run icons`
import { deflateSync } from 'node:zlib'
import { writeFileSync, mkdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const OUT = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'icons')
mkdirSync(OUT, { recursive: true })

// ---- PNG mínimo ----
const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
  return c >>> 0
})
const crc32 = (buf) => {
  let c = 0xffffffff
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}
function chunk(type, data) {
  const len = Buffer.alloc(4)
  len.writeUInt32BE(data.length)
  const td = Buffer.concat([Buffer.from(type), data])
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32(td))
  return Buffer.concat([len, td, crc])
}
function png(size, rgba) {
  const raw = Buffer.alloc((size * 4 + 1) * size)
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0
    rgba.copy(raw, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4)
  }
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(size, 0)
  ihdr.writeUInt32BE(size, 4)
  ihdr[8] = 8 // bits
  ihdr[9] = 6 // RGBA
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ])
}

// ---- dibujo (coordenadas normalizadas 0..1) ----
const inRoundRect = (x, y, x0, y0, x1, y1, r) => {
  const cx = Math.min(Math.max(x, x0 + r), x1 - r)
  const cy = Math.min(Math.max(y, y0 + r), y1 - r)
  return (x - cx) ** 2 + (y - cy) ** 2 <= r * r
}
const distSeg = (px, py, ax, ay, bx, by) => {
  const dx = bx - ax, dy = by - ay
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)))
  return Math.hypot(px - ax - t * dx, py - ay - t * dy)
}
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t)

/** Devuelve el color [r,g,b] de un punto. `pad` encoge el dibujo (iconos maskable). */
function shade(x, y, pad) {
  // fondo: degradado azul → violeta
  let c = mix([10, 132, 255], [120, 60, 230], (x + y) / 2)
  const s = (v) => pad + v * (1 - 2 * pad)
  // tarjeta-calendario
  const x0 = s(0.2), y0 = s(0.22), x1 = s(0.8), y1 = s(0.8), r = 0.09 * (1 - 2 * pad)
  if (inRoundRect(x, y, x0, y0, x1, y1, r)) {
    c = y < s(0.36) ? [255, 69, 58] : [255, 255, 255]
    // check
    const w = 0.045 * (1 - 2 * pad)
    const d = Math.min(distSeg(x, y, s(0.36), s(0.58), s(0.46), s(0.68)), distSeg(x, y, s(0.46), s(0.68), s(0.65), s(0.47)))
    if (d < w) c = [48, 180, 90]
  }
  // anillas
  for (const ax of [0.36, 0.64]) {
    if (distSeg(x, y, s(ax), s(0.17), s(ax), s(0.27)) < 0.025 * (1 - 2 * pad)) c = [235, 235, 245]
  }
  return c
}

function render(size, pad = 0) {
  const SS = 4 // supermuestreo para suavizar bordes
  const buf = Buffer.alloc(size * size * 4)
  for (let py = 0; py < size; py++)
    for (let px = 0; px < size; px++) {
      let acc = [0, 0, 0]
      for (let sy = 0; sy < SS; sy++)
        for (let sx = 0; sx < SS; sx++) {
          const c = shade((px + (sx + 0.5) / SS) / size, (py + (sy + 0.5) / SS) / size, pad)
          acc = acc.map((v, i) => v + c[i])
        }
      const o = (py * size + px) * 4
      buf[o] = acc[0] / (SS * SS)
      buf[o + 1] = acc[1] / (SS * SS)
      buf[o + 2] = acc[2] / (SS * SS)
      buf[o + 3] = 255
    }
  return png(size, buf)
}

const targets = [
  ['apple-touch-icon.png', 180, 0],
  ['icon-192.png', 192, 0],
  ['icon-512.png', 512, 0],
  ['icon-maskable-512.png', 512, 0.1],
]
for (const [name, size, pad] of targets) {
  writeFileSync(join(OUT, name), render(size, pad))
  console.log('✓', name)
}
