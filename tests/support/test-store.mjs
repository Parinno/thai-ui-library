// A fresh test database and storage folder per test file.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import pg from 'pg';
import { applySchema, DEFAULT_DATABASE_URL } from '../../db/apply-schema.mjs';

// Worktrees running tests at the same time share one Postgres; give each its own name.
const TEST_DB = process.env.TEST_DATABASE_NAME || 'thai_ui_test';

export async function freshTestStore() {
  const admin = new pg.Client({ connectionString: DEFAULT_DATABASE_URL });
  await admin.connect();
  await admin.query(`DROP DATABASE IF EXISTS ${TEST_DB} WITH (FORCE)`);
  await admin.query(`CREATE DATABASE ${TEST_DB}`);
  await admin.end();

  const databaseUrl = DEFAULT_DATABASE_URL.replace(/\/[^/]+$/, `/${TEST_DB}`);
  await applySchema(databaseUrl);
  const db = new pg.Client({ connectionString: databaseUrl });
  await db.connect();
  const storageDir = fs.mkdtempSync(path.join(os.tmpdir(), 'thai-ui-storage-'));
  return { databaseUrl, db, storageDir };
}
