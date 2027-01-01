// Reading and replacing a JSON or text file. A writer that crashes leaves the old file or the new one, never half of one:
// the text goes to a .tmp sibling, is fsynced, then renamed over the file. The collector's kept-captures tar leaves *.tmp out.
import fs from 'node:fs';
import path from 'node:path';

// The parsed file, or fallback when it does not exist. A file that exists but does not parse throws.
export function readJson(file, fallback) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (error) {
    if (error.code === 'ENOENT') return fallback;
    throw error;
  }
}

export function writeFileAtomically(file, text) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const temp = `${file}.${process.pid}.tmp`;
  const fd = fs.openSync(temp, 'w');
  try {
    fs.writeSync(fd, text);
    fs.fsyncSync(fd);
  } finally {
    fs.closeSync(fd);
  }
  fs.renameSync(temp, file);
}

export function writeJsonAtomically(file, value) {
  writeFileAtomically(file, `${JSON.stringify(value, null, 1)}\n`);
}
