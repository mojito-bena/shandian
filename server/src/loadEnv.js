import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const serverRoot = path.resolve(__dirname, '..');
const projectRoot = path.resolve(serverRoot, '..');

// Load .env files if present (server/.env takes priority over root .env, never overriding existing shell env)
for (const envPath of [path.join(serverRoot, '.env'), path.join(projectRoot, '.env')]) {
  if (fs.existsSync(envPath) && typeof process.loadEnvFile === 'function') {
    try {
      process.loadEnvFile(envPath);
    } catch {
      // Ignore malformed optional .env file; explicit shell env vars remain intact
    }
  }
}
