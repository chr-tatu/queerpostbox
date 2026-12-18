// Makes small WebP copies of the postcard images (and other large images)
// so the grid doesn't download full-size PNGs.
//
//   npm run images    create or update the WebP copies
//
// CI runs this before every build (.github/workflows/jekyll.yml), so the
// copies are never committed. Locally it's optional: without it the site
// simply shows the original images.
//
// Sources:  assets/postcards/*  and  assets/images/*  (png, jpg, jpeg)
// Output:   assets/optimized/<folder>/<name>-<width>.webp
// Index:    _data/images.json, read by the templates to build srcset.
//           Each entry stores a hash of its source, so a changed image is
//           re-encoded and an unchanged one is skipped.

import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { basename, dirname, extname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const SOURCE_DIRS = ['assets/postcards', 'assets/images'];
const OUT_DIR = 'assets/optimized';
const INDEX = '_data/images.json';
const WIDTHS = [480, 960, 1600];
const QUALITY = 80;
// Bump when the settings above change, so every image is re-encoded.
const VERSION = 2;

const oldIndex = existsSync(join(ROOT, INDEX))
  ? JSON.parse(readFileSync(join(ROOT, INDEX), 'utf8'))
  : {};
const index = {};

function sources() {
  return SOURCE_DIRS.flatMap(dir => {
    const abs = join(ROOT, dir);
    if (!existsSync(abs)) return [];
    return readdirSync(abs)
      .filter(f => /\.(png|jpe?g)$/i.test(f))
      .sort()
      .map(f => `${dir}/${f}`);
  });
}

// Widths to generate: the standard ones below the original, plus the
// original width itself so the largest copy is never upscaled.
function widthsFor(width) {
  const list = WIDTHS.filter(w => w < width * 0.9);
  if (width <= WIDTHS[WIDTHS.length - 1]) list.push(width);
  else if (!list.includes(WIDTHS[WIDTHS.length - 1])) list.push(WIDTHS[WIDTHS.length - 1]);
  return list;
}

for (const src of sources()) {
  const buf = readFileSync(join(ROOT, src));
  const hash = createHash('sha256').update(buf).update(`v${VERSION}`).digest('hex').slice(0, 16);
  const key = '/' + src;
  const old = oldIndex[key];
  const upToDate = old && old.hash === hash &&
    old.srcset.every(v => existsSync(join(ROOT, v.src.slice(1))));

  if (upToDate) {
    index[key] = old;
    continue;
  }
  // Phone photos are often stored sideways with an EXIF orientation flag.
  // Browsers honor it for the original, so the copies must be turned upright
  // (autoOrient) and their size read after turning.
  const meta = await sharp(buf).metadata();
  const { width, height } = meta.autoOrient ||
    (meta.orientation >= 5 ? { width: meta.height, height: meta.width } : meta);
  const folder = basename(dirname(src));
  const name = basename(src, extname(src));
  mkdirSync(join(ROOT, OUT_DIR, folder), { recursive: true });

  // Remove copies from an earlier version of this image
  if (old) old.srcset.forEach(v => rmSync(join(ROOT, v.src.slice(1)), { force: true }));

  const srcset = [];
  for (const w of widthsFor(width)) {
    const out = `${OUT_DIR}/${folder}/${name}-${w}.webp`;
    await sharp(buf).autoOrient().resize({ width: w }).webp({ quality: QUALITY, effort: 6 }).toFile(join(ROOT, out));
    srcset.push({ width: w, src: '/' + out });
  }
  index[key] = { hash, width, height, srcset };
  console.log(`optimized ${src} -> ${srcset.map(v => v.width).join(', ')}w`);
}

// Images whose source was deleted
for (const key of Object.keys(oldIndex)) {
  if (index[key]) continue;
  oldIndex[key].srcset.forEach(v => rmSync(join(ROOT, v.src.slice(1)), { force: true }));
  console.log(`removed copies of ${key.slice(1)}`);
}

writeFileSync(join(ROOT, INDEX), JSON.stringify(index, null, 2) + '\n');
console.log(`Wrote ${relative(ROOT, join(ROOT, INDEX))} (${Object.keys(index).length} images).`);
