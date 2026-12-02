#!/usr/bin/env node
/**
 * Build every app and site icon from the brand masters in `assets/brand/`:
 *
 * - `app-icon-1024.png` — the full-bleed square icon (iOS and the OS round it).
 * - `app-icon-maskable-1024.png` — the same art at 80% with the background
 *   carried to the edges, so Android's launcher masks never clip it.
 * - `bucket-mark.png` — the bucket alone on transparency, for favicons and
 *   the Buckets tab, where a dark square would look like a box.
 *
 * Run after changing the masters:
 *   npm install --no-save sharp && node scripts/generate-icons.mjs
 */
import { writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const brand = (file) => join(root, 'assets/brand', file)
const pub = (file) => join(root, 'public', file)

let sharp
try {
  sharp = (await import('sharp')).default
} catch {
  console.error('sharp is required.\nRun: npm install --no-save sharp && node scripts/generate-icons.mjs')
  process.exit(1)
}

const png = { compressionLevel: 9, adaptiveFiltering: true }

/** Opaque square icons (manifest "any", Apple touch). */
const square = [72, 96, 128, 144, 152, 192, 384, 512].map((size) => ({ size, file: `icons/icon-${size}.png` }))
square.push({ size: 180, file: 'apple-touch-icon.png' })

/** Android maskable icons. */
const maskable = [192, 512].map((size) => ({ size, file: `icons/icon-${size}-maskable.png` }))

/**
 * The bucket alone: favicons nearly fill their square so they stay legible in a
 * tab; the Buckets tab (shown up to 30px at 3x)
 * nearly fills its bubble too.
 */
const mark = [
  { size: 16, file: 'favicon-16.png', fill: 0.94 },
  { size: 32, file: 'favicon-32.png', fill: 0.94 },
  { size: 96, file: 'icons/bucket-mark-96.png', fill: 0.94 },
]

async function resize(source, size, { alpha, fill = 1 }) {
  const art = Math.round(size * fill)
  let img = sharp(source).resize(art, art, { kernel: 'lanczos3' })
  // A touch of sharpening keeps the smallest sizes from going soft.
  if (art <= 48) img = img.sharpen({ sigma: 0.5 })
  if (art < size) {
    const before = Math.floor((size - art) / 2)
    const after = size - art - before
    img = sharp(await img.png().toBuffer()).extend({
      top: before,
      bottom: after,
      left: before,
      right: after,
      background: { r: 0, g: 0, b: 0, alpha: 0 },
    })
  }
  if (!alpha) img = img.removeAlpha()
  return img.png(png).toBuffer()
}

for (const { size, file } of square) await writeFile(pub(file), await resize(brand('app-icon-1024.png'), size, { alpha: false }))
for (const { size, file } of maskable)
  await writeFile(pub(file), await resize(brand('app-icon-maskable-1024.png'), size, { alpha: false }))
for (const { size, file, fill } of mark)
  await writeFile(pub(file), await resize(brand('bucket-mark.png'), size, { alpha: true, fill }))

// In-app logo (header, sign-in): the icon zoomed in on the bucket so it reads
// at 34-48px, where the full icon's padding would leave it small.
const ART = { left: 179, top: 146, width: 666, height: 675 } // bucket bounds in the 1024 master
const zoom = Math.round(Math.max(ART.width, ART.height) / 0.9)
const zx = Math.round(ART.left + ART.width / 2 - zoom / 2)
const zy = Math.round(ART.top + ART.height / 2 - zoom / 2)
await writeFile(
  pub('icons/logo-192.png'),
  await sharp(brand('app-icon-1024.png'))
    .extract({ left: zx, top: zy, width: zoom, height: zoom })
    .resize(192, 192, { kernel: 'lanczos3' })
    .removeAlpha()
    .png(png)
    .toBuffer(),
)

// The marketing site's favicon.ico: 16, 32 and 48 px PNGs in one ICO file.
const icoSizes = [16, 32, 48]
const images = await Promise.all(
  icoSizes.map((size) => resize(brand('bucket-mark.png'), size, { alpha: true, fill: 0.94 })),
)
const header = Buffer.alloc(6 + 16 * images.length)
header.writeUInt16LE(0, 0)
header.writeUInt16LE(1, 2)
header.writeUInt16LE(images.length, 4)
let offset = header.length
images.forEach((data, i) => {
  const entry = 6 + 16 * i
  header.writeUInt8(icoSizes[i], entry)
  header.writeUInt8(icoSizes[i], entry + 1)
  header.writeUInt16LE(1, entry + 4)
  header.writeUInt16LE(32, entry + 6)
  header.writeUInt32LE(data.length, entry + 8)
  header.writeUInt32LE(offset, entry + 12)
  offset += data.length
})
await writeFile(join(root, 'site/public/favicon.ico'), Buffer.concat([header, ...images]))

console.log(`Wrote ${square.length + maskable.length + mark.length + 1} PNGs and site/public/favicon.ico`)
