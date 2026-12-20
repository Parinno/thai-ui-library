// Publishes pending Screen Versions that came from capture ingest, through the publisher's Python code.
// No face detection (ADR 0004). Images land in the published store; a Version only becomes 'done' after both files are written.
// Cutting error -> 'failed' (never public). Store write error -> stays 'pending' and is retried next time.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { fileURLToPath } from 'node:url';
import { recordSectionCheck } from './blank-section.mjs';

const WORKER = path.join(path.dirname(fileURLToPath(import.meta.url)), '../scripts/blur_worker.py');

function startWorker({ python, publisherDir, storeDir }) {
  const child = spawn(python, [WORKER, storeDir], {
    env: { ...process.env, PYTHONPATH: publisherDir },
    stdio: ['pipe', 'pipe', 'inherit'],
  });
  const answers = readline.createInterface({ input: child.stdout })[Symbol.asyncIterator]();
  const exited = new Promise((resolve) => child.on('close', resolve));
  return {
    async ask(request) {
      child.stdin.write(`${JSON.stringify(request)}\n`);
      const { value, done } = await answers.next();
      if (done) throw new Error(`blur worker exited (code ${await exited})`);
      return JSON.parse(value);
    },
    async stop() {
      child.stdin.end();
      return exited;
    },
  };
}

export async function blurPending({ db, storage, storeDir, python, publisherDir, limit = 500 }) {
  const { rows } = await db.query(
    `SELECT v.id, v.image_key_full, s.viewport, s.tile_index, v.capture->'tile'->>'count' AS tile_count
       FROM screen_version v JOIN screen s ON s.id = v.screen_id
      WHERE v.capture_id IS NOT NULL AND v.blur_state = 'pending'
      ORDER BY v.id LIMIT $1`,
    [limit],
  );
  const report = { pending: rows.length, done: 0, failed: 0, stillPending: 0, facesBlurred: 0, problems: [] };
  if (rows.length === 0) return report;

  const worker = startWorker({ python, publisherDir, storeDir });
  try {
    for (const row of rows) {
      const answer = await worker.ask({
        rawPath: storage.pathOf(row.image_key_full),
        viewport: row.viewport,
        tileIndex: row.tile_index,
        tileCount: Number(row.tile_count),
      });
      if (answer.blurState === 'done') {
        // Before 'done': a Version must never be listable without its check.
        await recordSectionCheck(db, answer.imageKeyPublic, fs.readFileSync(path.join(storeDir, answer.imageKeyPublic)));
        await db.query(
          `UPDATE screen_version SET blur_state = 'done', image_key_blurred = $2, image_key_public = $3,
                  faces_blurred = $4, width = $5, height = $6, blur_error = NULL
            WHERE id = $1 AND blur_state = 'pending'`,
          [row.id, answer.imageKeyFull, answer.imageKeyPublic, answer.facesBlurred, answer.width, answer.height],
        );
        report.done++;
        report.facesBlurred += answer.facesBlurred;
      } else {
        const state = answer.blurState === 'failed' ? 'failed' : 'pending';
        await db.query('UPDATE screen_version SET blur_state = $2, blur_error = $3 WHERE id = $1', [row.id, state, answer.error]);
        if (state === 'failed') report.failed++;
        else report.stillPending++;
        report.problems.push({ version: row.id, blurState: state, error: answer.error });
      }
    }
  } finally {
    await worker.stop();
  }
  return report;
}
