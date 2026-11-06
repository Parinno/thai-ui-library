// Applies db/schema.sql to DATABASE_URL (default: the docker-compose database).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

export const DEFAULT_DATABASE_URL = 'postgres://thai_ui:thai_ui@localhost:54329/thai_ui';
const SCHEMA_FILE = path.join(path.dirname(fileURLToPath(import.meta.url)), 'schema.sql');

export async function applySchema(databaseUrl = process.env.DATABASE_URL || DEFAULT_DATABASE_URL) {
  const client = new pg.Client({ connectionString: databaseUrl });
  await client.connect();
  try {
    await client.query(fs.readFileSync(SCHEMA_FILE, 'utf8'));
  } finally {
    await client.end();
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await applySchema();
  console.log('schema applied');
}
