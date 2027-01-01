// A fresh test database and storage folder per test file.
// The database name carries the process id (or TEST_DATABASE_NAME), so test runs in other worktrees don't drop it.
// schema false leaves it empty, as the capture workflow's Postgres is before it restores a dump into it.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import pg from 'pg';
import { applySchema, DEFAULT_DATABASE_URL } from '../../db/apply-schema.mjs';

async function asAdmin(sql) {
  const admin = new pg.Client({ connectionString: DEFAULT_DATABASE_URL });
  await admin.connect();
  try {
    await admin.query(sql);
  } finally {
    await admin.end();
  }
}

export async function freshTestStore({ schema = true } = {}) {
  const testDb = process.env.TEST_DATABASE_NAME || `thai_ui_test_${process.pid}`;
  await asAdmin(`DROP DATABASE IF EXISTS ${testDb} WITH (FORCE)`);
  await asAdmin(`CREATE DATABASE ${testDb}`);

  const databaseUrl = DEFAULT_DATABASE_URL.replace(/\/[^/]+$/, `/${testDb}`);
  if (schema) await applySchema(databaseUrl);
  const db = new pg.Client({ connectionString: databaseUrl });
  await db.connect();
  const storageDir = fs.mkdtempSync(path.join(os.tmpdir(), 'thai-ui-storage-'));
  return {
    name: testDb,
    databaseUrl,
    db,
    storageDir,
    async close() {
      await db.end();
      await asAdmin(`DROP DATABASE IF EXISTS ${testDb} WITH (FORCE)`);
      fs.rmSync(storageDir, { recursive: true, force: true });
    },
  };
}

// Clears the publish settings from a test's environment, so a developer shell that has B2 set cannot list the real bucket.
export function withoutPublishSettings(env) {
  for (const name of ['B2_BUCKET', 'B2_ENDPOINT', 'B2_REGION', 'B2_KEY_ID', 'B2_APPLICATION_KEY', 'B2_PREFIX', 'DATA_SERVICE_ENV_FILE']) delete env[name];
  return env;
}

// The after-hook of a test file that holds a store and a scratch folder.
export async function closeScratch(store, scratch) {
  await store?.close();
  if (scratch) fs.rmSync(scratch, { recursive: true, force: true });
}
