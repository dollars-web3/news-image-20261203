// Delivery program for the news-image-20261203 entry.
//
// The front page itself lives next to this file as entry.png. The
// harness runs this program offline and reads exactly one file back,
// /output/entry.png, so the work here is deliberately boring: check
// the stored image against the competition's own limits, copy it to
// the output directory, and prove the copy is byte-identical.
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const outDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
const BYTE_LIMIT = 1024 * 1024; // 1 MiB, the competition cap
const SIDE_LIMIT = 1024; // neither side may exceed 1024 pixels

function sniffKind(buf: Buffer): 'png' | 'jpeg' {
  // Format is decided by magic bytes; the file is called entry.png
  // whether the payload is a PNG or a JPEG.
  const isPng = buf.length > 4 && buf[0] === 0x89 && buf[1] === 0x50 &&
    buf[2] === 0x4e && buf[3] === 0x47;
  const isJpeg = buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 &&
    buf[2] === 0xff;
  if (isPng) return 'png';
  if (isJpeg) return 'jpeg';
  throw new Error('entry.png holds neither PNG nor JPEG bytes');
}

function pngSize(buf: Buffer): [number, number] {
  // IHDR follows the 8-byte signature; width and height are the two
  // big-endian uint32 fields at offsets 16 and 20.
  return [buf.readUInt32BE(16), buf.readUInt32BE(20)];
}

function jpegSize(buf: Buffer): [number, number] {
  // Walk marker segments from just past the SOI marker until a
  // start-of-frame segment shows up; it stores height, then width.
  let at = 2;
  while (at + 9 < buf.length && buf[at] === 0xff) {
    const marker = buf[at + 1];
    const isFrame = marker >= 0xc0 && marker <= 0xcf &&
      marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc;
    if (isFrame) {
      return [buf.readUInt16BE(at + 7), buf.readUInt16BE(at + 5)];
    }
    at += 2 + buf.readUInt16BE(at + 2);
  }
  throw new Error('no start-of-frame segment found in entry.png');
}

function sha256(buf: Buffer): string {
  return createHash('sha256').update(buf).digest('hex');
}

async function main(): Promise<void> {
  const stored = await readFile(join(here, 'entry.png'));
  if (stored.length === 0) {
    throw new Error('entry.png is empty');
  }
  const kind = sniffKind(stored);
  if (stored.length > BYTE_LIMIT) {
    throw new Error(
      `entry.png is ${stored.length} bytes, over the ${BYTE_LIMIT} cap`);
  }
  const [w, h] = kind === 'png' ? pngSize(stored) : jpegSize(stored);
  if (w > SIDE_LIMIT || h > SIDE_LIMIT) {
    throw new Error(`entry.png is ${w}x${h}, over the ${SIDE_LIMIT}px cap`);
  }
  await mkdir(outDir, { recursive: true });
  const target = join(outDir, 'entry.png');
  await writeFile(target, stored);
  const back = await readFile(target);
  if (sha256(back) !== sha256(stored)) {
    throw new Error('the delivered copy differs from the stored image');
  }
  console.log(
    `entry.png delivered: ${kind}, ${w}x${h}, ${stored.length} bytes, ` +
    `sha256 ${sha256(stored)}`);
}

await main();
