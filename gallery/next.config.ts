import path from 'node:path';
import type { NextConfig } from 'next';

// The gallery imports the query service from ../src, so the build root is the repo root.
const repoRoot = path.join(import.meta.dirname, '..');

const config: NextConfig = {
  turbopack: { root: repoRoot },
  outputFileTracingRoot: repoRoot,
};

export default config;
