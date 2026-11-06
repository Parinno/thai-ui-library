// A fresh test database and storage folder per test file.
// Worktrees share one Postgres server, so each checkout gets its own test database.
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { applySchema, DEFAULT_DATABASE_URL } from '../../db/apply-schema.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const TEST_DB = `thai_ui_test_${createHash('sha256').update(REPO).digest('hex').slice(0, 8)}`;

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
