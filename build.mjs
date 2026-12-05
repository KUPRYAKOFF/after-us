import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root = path.dirname(fileURLToPath(import.meta.url));
const out = path.join(root, 'dist');
await fs.mkdir(out, { recursive: true });
for (const file of ['index.html','privacy.html','style.css','garden.css','config.js','.nojekyll','assets','js']) {
  await fs.cp(path.join(root,file), path.join(out,file), { recursive: true });
}
console.log('Static site ready in dist/');
