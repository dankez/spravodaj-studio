import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');
const outDir = path.join(root, 'dist-php');
const clientDist = path.join(root, 'client/dist');
const phpSrc = path.join(root, 'php-backend');

async function copyDir(src, dest) {
  await fs.mkdir(dest, { recursive: true });
  const entries = await fs.readdir(src, { withFileTypes: true });
  for (const entry of entries) {
    const s = path.join(src, entry.name);
    const d = path.join(dest, entry.name);
    if (entry.isDirectory()) {
      await copyDir(s, d);
    } else {
      await fs.copyFile(s, d);
    }
  }
}

await fs.rm(outDir, { recursive: true, force: true });
await fs.mkdir(outDir, { recursive: true });

// 1. Copy built React frontend directly into root of dist-php/
await copyDir(clientDist, outDir);

// 2. Copy PHP backend (.htaccess, api/, data/.htaccess)
await copyDir(phpSrc, outDir);

console.log('WebSupport PHP balík pripravený v:', outDir);
