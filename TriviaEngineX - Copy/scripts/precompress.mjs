import { readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { brotliCompressSync, gzipSync, constants } from 'node:zlib';

async function compress(directory) {
  for (const item of await readdir(directory, { withFileTypes: true })) {
    const file = path.join(directory, item.name);
    if (item.isDirectory()) await compress(file);
    else if (/\.(js|css|html|json|svg)$/.test(file)) {
      const bytes = await readFile(file);
      await writeFile(file + '.gz', gzipSync(bytes, { level: 9 }));
      await writeFile(file + '.br', brotliCompressSync(bytes, { params: { [constants.BROTLI_PARAM_QUALITY]: 9 } }));
    }
  }
}
await compress('dist');
console.log('Prepared Brotli and gzip assets.');
