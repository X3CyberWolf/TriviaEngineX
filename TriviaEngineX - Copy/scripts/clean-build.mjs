import { rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

// Ship only assets referenced by the current build, including its lazy chunks.
rmSync(fileURLToPath(new URL('../dist', import.meta.url)), { recursive: true, force: true });
