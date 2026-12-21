// Prints the websites and pages that have no line in data/names/ yet, with the name the rules give each today.
// Read them, then add a line to sites.tsv or pages.tsv.
//   node scripts/unlisted-names.mjs [library.json]
// With no file: library.json from Backblaze when B2_BUCKET, B2_ENDPOINT, B2_REGION, B2_KEY_ID and
// B2_APPLICATION_KEY are set (a read key is enough), else ~/thai-ui-library-data/published-sample/library.json.
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parsePublishedLibrary } from '../src/library-query.mjs';
import { createRemoteLibrary } from '../src/remote-published.mjs';
import { b2ConfigFromEnv, createB2Storage } from '../src/storage.mjs';
import { unlistedReport } from '../src/unlisted-names.mjs';

async function libraryText(file) {
  const b2 = file ? null : b2ConfigFromEnv();
  if (!b2) return fs.readFileSync(file ?? path.join(os.homedir(), 'thai-ui-library-data/published-sample/library.json'), 'utf8');
  const remote = createRemoteLibrary({ storage: createB2Storage({ ...b2, prefix: process.env.PUBLISHED_STORE_B2_PREFIX || 'published/' }) });
  await remote.load();
  return remote.text();
}

const text = await libraryText(process.argv[2]);
const library = parsePublishedLibrary(text);
const libraryMd5 = crypto.createHash('md5').update(text).digest('hex');
process.stdout.write(unlistedReport(library, { libraryMd5, generatedAt: library.generatedAt }));
