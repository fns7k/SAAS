import { readdir, readFile, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';

const root = path.resolve(import.meta.dirname, '..');
const editorialDir = path.join(root, 'public');
const productsDir = path.join(root, 'public/folder-vtzz/products');

async function reencode(file, encode) {
  const before = (await stat(file)).size;
  const input = await readFile(file);
  const output = await encode(sharp(input));
  await writeFile(file, output);
  return [before, output.length];
}

const editorial = ['editorial-forest.webp', 'editorial-canopy.webp', 'editorial-leaves.webp', 'editorial-trail.webp'];
let totalBefore = 0;
let totalAfter = 0;

for (const name of editorial) {
  const file = path.join(editorialDir, name);
  const [before, after] = await reencode(file, image => image.webp({ quality: 72, effort: 6 }).toBuffer());
  totalBefore += before;
  totalAfter += after;
  console.log(`${name}: ${Math.round(before / 1024)} KB -> ${Math.round(after / 1024)} KB`);
}

const products = (await readdir(productsDir)).filter(name => name.endsWith('.png'));
for (const name of products) {
  const [before, after] = await reencode(
    path.join(productsDir, name),
    image => image.png({ palette: true, quality: 88, effort: 8, compressionLevel: 9 }).toBuffer(),
  );
  totalBefore += before;
  totalAfter += after;
}

console.log(`products: ${products.length} arquivos`);
console.log(`total: ${(totalBefore / 1024 / 1024).toFixed(2)} MB -> ${(totalAfter / 1024 / 1024).toFixed(2)} MB`);
