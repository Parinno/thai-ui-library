import path from 'node:path';
import type { NextConfig } from 'next';

// The gallery imports the query service from ../src, so the build root is the repo root.
const repoRoot = path.join(import.meta.dirname, '..');

const config: NextConfig = {
  turbopack: { root: repoRoot },
  outputFileTracingRoot: repoRoot,
  // The gallery was once organised by page type and Product alone; those addresses now live under Website.
  async redirects() {
    return [
      { source: '/flavors', destination: '/website/patterns', permanent: true },
      { source: '/flavors/:id', destination: '/website/patterns/:id', permanent: true },
      // Page types are now called patterns.
      { source: '/:kind/page-types', destination: '/:kind/patterns', permanent: true },
      { source: '/:kind/page-types/:id', destination: '/:kind/patterns/:id', permanent: true },
      { source: '/products/:id', destination: '/website/:id', permanent: true },
    ];
  },
};

export default config;
