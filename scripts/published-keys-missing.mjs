// One listing of the published prefix, then every image key in a local folder that is not in it.
//   node scripts/published-keys-missing.mjs <folder>
// Exit 0 when every key is listed. Exit 1 when any key is missing, the folder has no images/, or B2 fails.
// Exit 2 on usage. Prints nothing secret. B2_* come from the environment, or from DATA_SERVICE_ENV_FILE
// when that is set (the data-service file is the write key; that is fine for this check, which only lists).
import fs from 'node:fs';
import path from 'node:path';
import { loadEnvFileFromEnv } from '../src/env-file.mjs';
import { b2ConfigFromEnv, createB2Storage } from '../src/storage.mjs';
import { loadPublishedCatalog, stagedImageKeys } from '../src/published-catalog.mjs';

const folder = process.argv[2];
if (!folder) {
  console.error('usage: node scripts/published-keys-missing.mjs <folder>');
  process.exit(2);
}

loadEnvFileFromEnv();
const storeDir = path.resolve(folder);
const images = path.join(storeDir, 'images');
if (!fs.existsSync(images)) {
  console.error(`no images/ in ${storeDir}`);
  process.exit(1);
}

let config;
try {
  config = b2ConfigFromEnv();
} catch (error) {
  console.error(error.message);
  process.exit(1);
}
if (!config) {
  console.error('set B2_BUCKET, B2_ENDPOINT, B2_REGION, B2_KEY_ID and B2_APPLICATION_KEY');
  process.exit(1);
}

const prefix = process.env.B2_PREFIX || 'published/';
const storage = createB2Storage({ ...config, prefix: prefix.endsWith('/') ? prefix : `${prefix}/` });
let listed;
try {
  listed = await loadPublishedCatalog(storage);
} catch (error) {
  console.error(`${error.name}: ${error.message}`);
  process.exit(1);
}

const local = stagedImageKeys(storeDir);
const missing = local.filter((key) => !listed.has(key));
console.log(JSON.stringify({
  folder: storeDir,
  listRequests: 1,
  listed: listed.size,
  local: local.length,
  missing: missing.length,
  keys: missing,
}, null, 1));
process.exit(missing.length ? 1 : 0);
