import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const distDir = path.join(rootDir, 'dist');

async function copyDir(src, dest, skipFn) {
  await fs.mkdir(dest, { recursive: true });
  const entries = await fs.readdir(src, { withFileTypes: true });
  for (const entry of entries) {
    if (skipFn && skipFn(entry.name)) continue;
    const srcPath = path.join(src, entry.name);
    const destPath = path.join(dest, entry.name);
    if (entry.isDirectory()) {
      await copyDir(srcPath, destPath, skipFn);
    } else {
      await fs.copyFile(srcPath, destPath);
    }
  }
}

async function main() {
  // 1. Vyčistiť cieľový dist/
  await fs.rm(distDir, { recursive: true, force: true });
  await fs.mkdir(distDir, { recursive: true });

  // 2. Skopírovať server/dist, client/dist a shared/ (bez test súborov)
  await copyDir(path.join(rootDir, 'server/dist'), path.join(distDir, 'server/dist'));
  await copyDir(path.join(rootDir, 'client/dist'), path.join(distDir, 'client/dist'));
  await copyDir(
    path.join(rootDir, 'shared/dist'),
    path.join(distDir, 'shared/dist'),
    (name) => name.includes('.test.'),
  );
  await fs.copyFile(
    path.join(rootDir, 'shared/package.json'),
    path.join(distDir, 'shared/package.json'),
  );

  // 3. Vygenerovať samostatný produkčný package.json bez workspace "*" konfliktov
  const serverPkg = JSON.parse(await fs.readFile(path.join(rootDir, 'server/package.json'), 'utf8'));
  const prodDeps = { ...(serverPkg.dependencies || {}) };
  prodDeps['@spravodaj/shared'] = 'file:./shared';

  const distPkg = {
    name: 'spravodaj-sss-studio',
    version: serverPkg.version || '1.0.0',
    private: true,
    type: 'module',
    main: 'server/dist/index.js',
    scripts: {
      start: 'node server/dist/index.js',
    },
    dependencies: prodDeps,
    engines: {
      node: '>=20.0.0',
    },
  };

  await fs.writeFile(
    path.join(distDir, 'package.json'),
    `${JSON.stringify(distPkg, null, 2)}\n`,
    'utf8',
  );

  // 4. Šablóna .env.example, prázdny data/.gitkeep a návod pre WebSupport
  await fs.copyFile(path.join(rootDir, '.env.example'), path.join(distDir, '.env.example'));
  await fs.mkdir(path.join(distDir, 'data'), { recursive: true });
  await fs.writeFile(path.join(distDir, 'data/.gitkeep'), '', 'utf8');

  const deployGuide = `Spravodaj SSS Studio — Nasadenie na WebSupport (Node.js hosting)
================================================================

1. Nahrajte celý obsah tohto adresára (dist/) cez FTP/SFTP do koreňa vašej Node.js aplikácie na WebSupporte.
2. Premenujte .env.example na .env a upravte hodnoty (odporúčané nastaviť API_TOKEN).
   Pozn.: PORT nastavuje WebSupport automaticky.
3. V prostredí Node.js (SSH alebo WebAdmin) spustite inštaláciu produkčných závislostí:
     npm install --omit=dev
4. V WebSupport WebAdmine nastavte:
     - Node.js verzia: 20 alebo novšia
     - Štartovací príkaz: npm start   (alebo: node server/dist/index.js)
     - Prístupový súbor / entrypoint: server/dist/index.js
5. Priečinok data/ obsahuje všetky čísla, články, originálne médiá (SVG/JPG/PNG) aj zoznam povolených užívateľov (users.json) — zálohujte ho!
6. Pri prvom otvorení portálu vytvoríte prvého správcu (Admin), alebo nastavte ADMIN_EMAIL + ADMIN_PASSWORD v .env.
7. Tlačové CMYK PDF/X-4 generujte cez 1-klik GitHub Sync (pribalený workflow build-spravodaj.yml).
`;
  await fs.writeFile(path.join(distDir, 'DEPLOY_WEBSUPPORT.txt'), deployGuide, 'utf8');

  console.log(`WebSupport balík pripravený v: ${distDir}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
