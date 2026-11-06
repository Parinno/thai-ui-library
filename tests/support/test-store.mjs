// A fresh test database and storage folder per test file.
// The database name carries the process id: worktrees share one Postgres server.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import pg from 'pg';
import { applySchema, DEFAULT_DATABASE_URL } from '../../db/apply-schema.mjs';

const TEST_DB = `thai_ui_test_${process.pid}`;

async function asAdmin(sql) {
  const admin = new pg.Client({ connectionString: DEFAULT_DATABASE_URL });
  await admin.connect();
  try {
    await admin.query(sql);
  } finally {
    await admin.end();
  }
}

export async function freshTestStore() {
  await asAdmin(`DROP DATABASE IF EXISTS ${TEST_DB} WITH (FORCE)`);
  await asAdmin(`CREATE DATABASE ${TEST_DB}`);

  const databaseUrl = DEFAULT_DATABASE_URL.replace(/\/[^/]+$/, `/${TEST_DB}`);
  await applySchema(databaseUrl);
  const db = new pg.Client({ connectionString: databaseUrl });
  await db.connect();
  const storageDir = fs.mkdtempSync(path.join(os.tmpdir(), 'thai-ui-storage-'));
  return {
    databaseUrl,
    db,
    storageDir,
    async close() {
      await db.end();
      await asAdmin(`DROP DATABASE IF EXISTS ${TEST_DB} WITH (FORCE)`);
      fs.rmSync(storageDir, { recursive: true, force: true });
    },
  };
}
