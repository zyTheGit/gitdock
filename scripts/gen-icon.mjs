// 生成应用图标的源 PNG（1024x1024）：强调色圆角方块 + 品牌标记 I.dock
// （圆点 + 向下箭头，与设计稿及「关于」页 .about-mark 同一图形），
// 再交给 `tauri icon` 派生各平台图标；不依赖任何绘图库。
// 用法：node scripts/gen-icon.mjs [输出路径] && npx tauri icon <输出路径> -o src-tauri/icons
import { deflateSync } from 'node:zlib'
import { writeFileSync, mkdirSync } from 'node:fs'
import { dirname } from 'node:path'

const SIZE = 1024
// A 深岩 Slate 的强调色与墨字（缺省方案）。
const bg = [107, 160, 255]
const ink = [6, 16, 33]
const RADIUS = SIZE * 0.2

// 16×16 网格上的 I.dock：circle(8,3.8,r1.9) + M8 5.7v6.1 + M4.4 9.6 8 12.1l3.6-2.5，描边 1.8。
const GLYPH = 0.52 // 图形占画布比例
const OFF = (1 - GLYPH) / 2
const s = (v) => (OFF + (v / 16) * GLYPH) * SIZE
const W = (1.8 / 16) * GLYPH * SIZE
const CIRCLE = { x: s(8), y: s(3.8), r: (1.9 / 16) * GLYPH * SIZE }
const PATH = [
  [s(8), s(5.7), s(8), s(11.8)],
  [s(4.4), s(9.6), s(8), s(12.1)],
  [s(8), s(12.1), s(11.6), s(9.6)],
]

function segDist(px, py, a) {
  const dx = a[2] - a[0]
  const dy = a[3] - a[1]
  const t = Math.max(0, Math.min(1, ((px - a[0]) * dx + (py - a[1]) * dy) / (dx * dx + dy * dy)))
  return Math.hypot(px - (a[0] + dx * t), py - (a[1] + dy * t))
}

function insideRoundedRect(x, y) {
  const c = SIZE / 2
  const qx = Math.abs(x - c) - (c - RADIUS)
  const qy = Math.abs(y - c) - (c - RADIUS)
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) <= RADIUS
}

function onGlyph(x, y) {
  if (Math.abs(Math.hypot(x - CIRCLE.x, y - CIRCLE.y) - CIRCLE.r) <= W / 2) return true
  return PATH.some((a) => segDist(x, y, a) <= W / 2)
}

const pixels = new Uint8Array(SIZE * SIZE * 4)
const SS = 4 // 4×4 超采样抗锯齿
for (let j = 0; j < SIZE; j++) {
  for (let i = 0; i < SIZE; i++) {
    let base = 0
    let mark = 0
    for (let sy = 0; sy < SS; sy++) {
      for (let sx = 0; sx < SS; sx++) {
        const x = i + (sx + 0.5) / SS
        const y = j + (sy + 0.5) / SS
        if (!insideRoundedRect(x, y)) continue
        base++
        if (onGlyph(x, y)) mark++
      }
    }
    const k = (j * SIZE + i) * 4
    if (base === 0) continue
    const t = mark / base
    for (let c = 0; c < 3; c++) pixels[k + c] = Math.round(bg[c] * (1 - t) + ink[c] * t)
    pixels[k + 3] = Math.round((base / (SS * SS)) * 255)
  }
}

function crc32(buf) {
  let c
  const table = new Int32Array(256)
  for (let n = 0; n < 256; n++) {
    c = n
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    table[n] = c
  }
  let crc = -1
  for (let i = 0; i < buf.length; i++) crc = table[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8)
  return (crc ^ -1) >>> 0
}

function chunk(type, data) {
  const len = Buffer.alloc(4)
  len.writeUInt32BE(data.length)
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data])
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32(body))
  return Buffer.concat([len, body, crc])
}

const raw = Buffer.alloc(SIZE * (SIZE * 4 + 1))
for (let j = 0; j < SIZE; j++) {
  raw[j * (SIZE * 4 + 1)] = 0
  Buffer.from(pixels.buffer, j * SIZE * 4, SIZE * 4).copy(raw, j * (SIZE * 4 + 1) + 1)
}

const ihdr = Buffer.alloc(13)
ihdr.writeUInt32BE(SIZE, 0)
ihdr.writeUInt32BE(SIZE, 4)
ihdr[8] = 8
ihdr[9] = 6
const png = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  chunk('IHDR', ihdr),
  chunk('IDAT', deflateSync(raw, { level: 9 })),
  chunk('IEND', Buffer.alloc(0)),
])

const out = process.argv[2] ?? 'src-tauri/icons/source.png'
mkdirSync(dirname(out), { recursive: true })
writeFileSync(out, png)
console.log(`icon source written: ${out}`)
