// Loads KEY=value lines from DATA_SERVICE_ENV_FILE (if set) into process.env. Variables already set win.
// Only an explicit path is read, so tests and one-off runs never pick up the real credentials by accident.
import fs from 'node:fs';
import path from 'node:path';

export function loadEnvFileFromEnv(env = process.env) {
  const file = env.DATA_SERVICE_ENV_FILE;
  if (!file) return;
  if (!fs.existsSync(file)) throw new Error(`DATA_SERVICE_ENV_FILE points at a missing file: ${path.resolve(file)}`);
  process.loadEnvFile(file);
}
