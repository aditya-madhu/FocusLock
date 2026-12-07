import { mkdirSync, writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';

const directory = new URL('../public/icons/', import.meta.url);

function chunk(name, data) {
  const typeAndData = Buffer.concat([Buffer.from(name), data]);
  let checksum = 0xffffffff;
  for (const byte of typeAndData) {
    checksum ^= byte;
    for (let bit = 0; bit < 8; bit++) checksum = (checksum >>> 1) ^ ((checksum & 1) ? 0xedb88320 : 0);
  }
  const length = Buffer.alloc(4);
  const crc = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  crc.writeUInt32BE((checksum ^ 0xffffffff) >>> 0);
  return Buffer.concat([length, typeAndData, crc]);
}

function roundedBox(x, y, left, top, width, height, radius) {
  const dx = Math.max(left + radius - x, 0, x - (left + width - radius));
  const dy = Math.max(top + radius - y, 0, y - (top + height - radius));
  return Math.hypot(dx, dy) <= radius;
}

function sample(x, y) {
  if (!roundedBox(x, y, 1, 1, 46, 46, 11)) return [0, 0, 0, 0];
  const lockBody = roundedBox(x, y, 12.5, 22, 23, 14.5, 3);
  const shackle = roundedBox(x, y, 17, 11, 14, 20, 7) && !roundedBox(x, y, 20, 14, 8, 18, 4);
  const hole = Math.hypot(x - 24, y - 28) < 1.8 || (Math.abs(x - 24) < 1 && y > 28 && y < 32);
  if ((lockBody || shackle) && !hole) return [251, 249, 255, 255];
  const blend = (x + y) / 96;
  return [Math.round(95 - 37 * blend), Math.round(72 - 30 * blend), Math.round(217 - 52 * blend), 255];
}

export function renderIcon(size) {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header[8] = 8;
  header[9] = 6;
  const data = Buffer.alloc(size * (size * 4 + 1));
  for (let row = 0; row < size; row++) {
    for (let column = 0; column < size; column++) {
      const samples = [0, 0, 0, 0];
      for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) {
        const color = sample((column + (x + .5) / 4) * 48 / size, (row + (y + .5) / 4) * 48 / size);
        color.forEach((value, index) => { samples[index] += value; });
      }
      const start = row * (size * 4 + 1) + column * 4 + 1;
      const covered = samples[3] / 255;
      for (let channel = 0; channel < 3; channel++) data[start + channel] = covered ? Math.round(samples[channel] / covered) : 0;
      data[start + 3] = Math.round(samples[3] / 16);
    }
  }
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', header),
    chunk('IDAT', deflateSync(data)), chunk('IEND', Buffer.alloc(0)),
  ]);
}

mkdirSync(directory, { recursive: true });
for (const size of [16, 32, 48, 128]) writeFileSync(new URL(size + '.png', directory), renderIcon(size));
