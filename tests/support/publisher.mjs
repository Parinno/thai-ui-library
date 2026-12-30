// The publisher that the blur and image steps run, when a test sets PUBLISHER_PYTHON (pillow) and a publisher folder.
import fs from 'node:fs';
import path from 'node:path';
import { REPO } from './repo.mjs';

export const PUBLISHER_DIR = process.env.PUBLISHER_DIR || REPO;
export const PUBLISHER_PYTHON = process.env.PUBLISHER_PYTHON;
export const canPublish = Boolean(PUBLISHER_PYTHON) && fs.existsSync(path.join(PUBLISHER_DIR, 'publisher'));
