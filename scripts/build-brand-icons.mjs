/**
 * Generates every file that carries the MagicLens mark, from one geometry:
 *
 *   src/renderer/src/assets/logo.svg   the mark the interface draws (scales to any size)
 *   resources/icon.png                 window, dock and notification icon (1024x1024)
 *   build/icon.png                     the packaged app's icon; electron-builder derives icns/ico
 *   resources/trayTemplate.svg         macOS menu-bar mark, for reference
 *   resources/trayTemplate.png         18x18
 *   resources/trayTemplate@2x.png      36x36
 *
 * Run: node scripts/build-brand-icons.mjs
 *
 * The mark is a lens (a ring) holding a command prompt: a chevron and a cursor. Edit the
 * geometry here, not in the generated files.
 *
 * Why a hand-rolled rasteriser rather than an SVG library: the main process and the packager
 * need PNG, and nothing installed here turns SVG into PNG reliably (no rsvg, ImageMagick or
 * cairosvg; qlmanage renders stroke-only artwork blank). Adding sharp or node-canvas for a
 * handful of icons is a heavy dependency. The mark is pure geometry (a rounded square, a ring,
 * three segments), so each shape is a signed distance and its edge coverage is exact, and the
 * output is deterministic and dependency-free.
 */
/* global Buffer, console */
import { deflateSync } from 'node:zlib'
import { writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')

// ---------------------------------------------------------------- colours

const NAVY_LIGHT = '#1B2640'
const NAVY_DARK = '#141B2D'
const SKY = '#38BDF8'
const LENS_BLUE = '#2563EB'
const TERMINAL_A = '#34D399'
const TERMINAL_B = '#2DD4BF'
const WHITE = '#FFFFFF'
const BLACK = '#000000'

const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))

// ---------------------------------------------------------------- shapes

/** A stroked line with round ends: the distance to segment ab, less half the stroke. */
function capsule([ax, ay], [bx, by], width) {
  const dx = bx - ax
  const dy = by - ay
  const lenSq = dx * dx + dy * dy
  return (x, y) => {
    const t = lenSq === 0 ? 0 : Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / lenSq))
    return Math.hypot(x - (ax + t * dx), y - (ay + t * dy)) - width / 2
  }
}

/** A stroked circle. */
function ring(cx, cy, radius, width) {
  return (x, y) => Math.abs(Math.hypot(x - cx, y - cy) - radius) - width / 2
}

/** A filled square with rounded corners. */
function roundedSquare(left, top, size, radius) {
  const half = size / 2
  return (x, y) => {
    const qx = Math.abs(x - left - half) - half + radius
    const qy = Math.abs(y - top - half) - half + radius
    return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - radius
  }
}

const union = (...shapes) => (x, y) => Math.min(...shapes.map((shape) => shape(x, y)))

const solid = (hex) => {
  const colour = rgb(hex)
  return () => colour
}

/** A two-stop gradient along the line from a to b, as SVG's `userSpaceOnUse` draws it. */
function gradient([ax, ay], [bx, by], from, to) {
  const start = rgb(from)
  const end = rgb(to)
  const dx = bx - ax
  const dy = by - ay
  const lenSq = dx * dx + dy * dy
  return (x, y) => {
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / lenSq))
    return start.map((channel, i) => channel + (end[i] - channel) * t)
  }
}

// ---------------------------------------------------------------- app mark (512 units)

const APP = 512
/** Clear space around the tile, so the icon sits in the dock like its neighbours. */
const TILE = { left: 16, top: 16, size: 480, radius: 108 }
const LENS = { cx: 256, cy: 256, radius: 141, width: 41 }
const CHEVRON = { points: [[203, 209], [254, 256], [203, 303]], width: 28 }
const CURSOR = { from: [271, 303], to: [318, 303], width: 28 }

const tileEnd = TILE.left + TILE.size
const lensFrom = LENS.cx - LENS.radius - LENS.width / 2
const lensTo = LENS.cx + LENS.radius + LENS.width / 2
const cursorFrom = CURSOR.from[0] - CURSOR.width / 2
const cursorTo = CURSOR.to[0] + CURSOR.width / 2

/** Bottom layer first. */
const appLayers = [
  {
    shape: roundedSquare(TILE.left, TILE.top, TILE.size, TILE.radius),
    paint: gradient([TILE.left, TILE.top], [tileEnd, tileEnd], NAVY_LIGHT, NAVY_DARK)
  },
  {
    shape: ring(LENS.cx, LENS.cy, LENS.radius, LENS.width),
    paint: gradient([lensFrom, lensFrom], [lensTo, lensTo], SKY, LENS_BLUE)
  },
  {
    shape: union(
      capsule(CHEVRON.points[0], CHEVRON.points[1], CHEVRON.width),
      capsule(CHEVRON.points[1], CHEVRON.points[2], CHEVRON.width)
    ),
    paint: solid(WHITE)
  },
  {
    shape: capsule(CURSOR.from, CURSOR.to, CURSOR.width),
    paint: gradient([cursorFrom, 0], [cursorTo, 0], TERMINAL_A, TERMINAL_B)
  }
]

const points = (list) => list.map(([x, y]) => `${x},${y}`).join(' ')

const appSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${APP} ${APP}" role="img" aria-label="MagicLens">
  <!-- Generated by scripts/build-brand-icons.mjs: edit the geometry there, not here. -->
  <defs>
    <linearGradient id="tile" gradientUnits="userSpaceOnUse" x1="${TILE.left}" y1="${TILE.top}" x2="${tileEnd}" y2="${tileEnd}">
      <stop offset="0" stop-color="${NAVY_LIGHT}"/><stop offset="1" stop-color="${NAVY_DARK}"/>
    </linearGradient>
    <linearGradient id="lens" gradientUnits="userSpaceOnUse" x1="${lensFrom}" y1="${lensFrom}" x2="${lensTo}" y2="${lensTo}">
      <stop offset="0" stop-color="${SKY}"/><stop offset="1" stop-color="${LENS_BLUE}"/>
    </linearGradient>
    <linearGradient id="cursor" gradientUnits="userSpaceOnUse" x1="${cursorFrom}" y1="0" x2="${cursorTo}" y2="0">
      <stop offset="0" stop-color="${TERMINAL_A}"/><stop offset="1" stop-color="${TERMINAL_B}"/>
    </linearGradient>
  </defs>
  <rect x="${TILE.left}" y="${TILE.top}" width="${TILE.size}" height="${TILE.size}" rx="${TILE.radius}" fill="url(#tile)"/>
  <circle cx="${LENS.cx}" cy="${LENS.cy}" r="${LENS.radius}" fill="none" stroke="url(#lens)" stroke-width="${LENS.width}"/>
  <polyline points="${points(CHEVRON.points)}" fill="none" stroke="${WHITE}" stroke-width="${CHEVRON.width}" stroke-linecap="round" stroke-linejoin="round"/>
  <line x1="${CURSOR.from[0]}" y1="${CURSOR.from[1]}" x2="${CURSOR.to[0]}" y2="${CURSOR.to[1]}" stroke="url(#cursor)" stroke-width="${CURSOR.width}" stroke-linecap="round"/>
</svg>
`

// ---------------------------------------------------------------- menu-bar mark (18pt units)

/**
 * The same lens and prompt, redrawn for 18pt: no tile and no colour (macOS tints a template
 * image itself), and strokes close to the weight of the system's own menu-bar icons.
 */
const TRAY = 18
const TRAY_LENS = { cx: 9, cy: 9, radius: 7, width: 1.6 }
const TRAY_CHEVRON = { points: [[6.2, 6.6], [8.8, 9], [6.2, 11.4]], width: 1.5 }
const TRAY_CURSOR = { from: [9.9, 11.4], to: [11.9, 11.4], width: 1.5 }

const trayLayers = [
  {
    shape: union(
      ring(TRAY_LENS.cx, TRAY_LENS.cy, TRAY_LENS.radius, TRAY_LENS.width),
      capsule(TRAY_CHEVRON.points[0], TRAY_CHEVRON.points[1], TRAY_CHEVRON.width),
      capsule(TRAY_CHEVRON.points[1], TRAY_CHEVRON.points[2], TRAY_CHEVRON.width),
      capsule(TRAY_CURSOR.from, TRAY_CURSOR.to, TRAY_CURSOR.width)
    ),
    paint: solid(BLACK)
  }
]

const traySvg = `<svg xmlns="http://www.w3.org/2000/svg" width="${TRAY}" height="${TRAY}" viewBox="0 0 ${TRAY} ${TRAY}">
  <!--
    Generated by scripts/build-brand-icons.mjs: edit the geometry there, not here.
    Pure black on transparent is what macOS template images require; the system applies the colour.
  -->
  <g fill="none" stroke="${BLACK}" stroke-linecap="round" stroke-linejoin="round">
    <circle cx="${TRAY_LENS.cx}" cy="${TRAY_LENS.cy}" r="${TRAY_LENS.radius}" stroke-width="${TRAY_LENS.width}"/>
    <polyline points="${points(TRAY_CHEVRON.points)}" stroke-width="${TRAY_CHEVRON.width}"/>
    <line x1="${TRAY_CURSOR.from[0]}" y1="${TRAY_CURSOR.from[1]}" x2="${TRAY_CURSOR.to[0]}" y2="${TRAY_CURSOR.to[1]}" stroke-width="${TRAY_CURSOR.width}"/>
  </g>
</svg>
`

// ---------------------------------------------------------------- rasteriser

/**
 * Renders layers to RGBA. A pixel's share of a shape is read from the shape's distance at the
 * pixel centre, which is exact for a straight edge and close enough for these curves; 2x2
 * sub-pixels smooth the places where two edges meet inside one pixel.
 */
function rasterise(pixels, units, layers) {
  const scale = pixels / units
  const SS = 2
  const data = Buffer.alloc(pixels * pixels * 4)

  for (let py = 0; py < pixels; py++) {
    for (let px = 0; px < pixels; px++) {
      let red = 0
      let green = 0
      let blue = 0
      let alpha = 0
      for (let sy = 0; sy < SS; sy++) {
        for (let sx = 0; sx < SS; sx++) {
          const x = (px + (sx + 0.5) / SS) / scale
          const y = (py + (sy + 0.5) / SS) / scale
          let r = 0
          let g = 0
          let b = 0
          let a = 0
          for (const { shape, paint } of layers) {
            const cover = Math.max(0, Math.min(1, 0.5 - shape(x, y) * scale * SS))
            if (cover === 0) continue
            const [lr, lg, lb] = paint(x, y)
            r = lr * cover + r * (1 - cover)
            g = lg * cover + g * (1 - cover)
            b = lb * cover + b * (1 - cover)
            a = cover + a * (1 - cover)
          }
          red += r
          green += g
          blue += b
          alpha += a
        }
      }
      // The sums are alpha-weighted; PNG stores straight colour.
      const i = (py * pixels + px) * 4
      if (alpha > 0) {
        data[i] = Math.round(red / alpha)
        data[i + 1] = Math.round(green / alpha)
        data[i + 2] = Math.round(blue / alpha)
      }
      data[i + 3] = Math.round((alpha / (SS * SS)) * 255)
    }
  }
  return data
}

// ---------------------------------------------------------------- png encoder

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
  return c >>> 0
})

function crc32(buf) {
  let c = 0xffffffff
  for (const byte of buf) c = CRC_TABLE[(c ^ byte) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}

function chunk(type, body) {
  const len = Buffer.alloc(4)
  len.writeUInt32BE(body.length)
  const typed = Buffer.concat([Buffer.from(type, 'ascii'), body])
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32(typed))
  return Buffer.concat([len, typed, crc])
}

function encodePng(rgba, size) {
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(size, 0)
  ihdr.writeUInt32BE(size, 4)
  ihdr[8] = 8 // bit depth
  ihdr[9] = 6 // colour type: RGBA
  // 10-12: deflate / adaptive filtering / no interlace, all zero.

  // Each scanline is prefixed with its filter byte; 0 (None) keeps the encoder trivial.
  const raw = Buffer.alloc((size * 4 + 1) * size)
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0
    rgba.copy(raw, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4)
  }

  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0))
  ])
}

// ---------------------------------------------------------------- write

function write(path, body, note = '') {
  writeFileSync(join(root, path), body)
  console.log(note ? `${path} (${note})` : path)
}

write('src/renderer/src/assets/logo.svg', appSvg)

const APP_PIXELS = 1024
const appPng = encodePng(rasterise(APP_PIXELS, APP, appLayers), APP_PIXELS)
for (const path of ['resources/icon.png', 'build/icon.png']) {
  write(path, appPng, `${APP_PIXELS}x${APP_PIXELS}, ${appPng.length} bytes`)
}

write('resources/trayTemplate.svg', traySvg)
for (const [name, pixels] of [['trayTemplate.png', 18], ['trayTemplate@2x.png', 36]]) {
  const png = encodePng(rasterise(pixels, TRAY, trayLayers), pixels)
  write(`resources/${name}`, png, `${pixels}x${pixels}, ${png.length} bytes`)
}
