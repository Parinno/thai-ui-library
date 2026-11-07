// Writes Products, Pages, Screens, Screen Versions and Runs to Postgres.
// First half of the two-part advisory lock key; the second half is the run id.
export const RUN_LOCK_NAMESPACE = 1;

// `db` is one connection held for the whole run, so the run's advisory lock lives as long as the run.
export function createStore(db) {
  // Only one process may work on a run: a second one resuming it would delete the first one's Versions.
  async function takeRunLock(runId) {
    const { rows } = await db.query('SELECT pg_try_advisory_lock($1, $2) AS taken', [RUN_LOCK_NAMESPACE, runId]);
    if (!rows[0].taken) throw new Error(`run ${runId} is already in progress`);
  }

  return {
    // Resumes the latest unfinished run started this month (Bangkok time) with the same `only`,
    // or starts a new one. An unfinished run from an earlier month is left alone, never resumed.
    // returns { id, progress, report, resumed }
    async resumeOrStartRun({ only }) {
      const options = JSON.stringify({ only });
      const { rows: open } = await db.query(
        `SELECT id, progress, report FROM run
          WHERE finished_at IS NULL AND options = $1::jsonb
            AND date_trunc('month', started_at AT TIME ZONE 'Asia/Bangkok')
              = date_trunc('month', now() AT TIME ZONE 'Asia/Bangkok')
          ORDER BY id DESC LIMIT 1`,
        [options],
      );
      if (open.length) {
        await takeRunLock(open[0].id);
        return { ...open[0], resumed: true };
      }
      const { rows } = await db.query('INSERT INTO run (options) VALUES ($1) RETURNING id, progress, report', [options]);
      await takeRunLock(rows[0].id);
      return { ...rows[0], resumed: false };
    },
    // Lets go of the run's lock. Closing the connection does the same, so a crashed run is never stuck.
    async releaseRun(runId) {
      await db.query('SELECT pg_advisory_unlock($1, $2)', [RUN_LOCK_NAMESPACE, runId]);
    },
    async recordProgress(runId, domain, stage, state) {
      await db.query(
        `UPDATE run SET progress = jsonb_set(progress, ARRAY[$2::text], coalesce(progress->$2, '{}') || jsonb_build_object($3::text, $4::text))
          WHERE id = $1`,
        [runId, domain, stage, state],
      );
    },
    async saveReport(runId, report) {
      await db.query('UPDATE run SET report = $2 WHERE id = $1', [runId, report]);
    },
    async finishRun(runId, report) {
      await db.query('UPDATE run SET finished_at = now(), report = $2 WHERE id = $1', [runId, report]);
    },
    async upsertProduct({ domain, source }) {
      const { rows } = await db.query(
        `INSERT INTO product (name, domain, source) VALUES ($1, $1, $2)
         ON CONFLICT (domain) DO UPDATE SET source = coalesce(product.source, EXCLUDED.source)
         RETURNING id`,
        [domain, source],
      );
      return rows[0].id;
    },
    // Seed list builder output: insert, or update the Product with the same domain.
    async saveSeedProduct({ domain, name, category, kinds, source, cruxRank }) {
      await db.query(
        `INSERT INTO product (name, domain, category, kinds, source, crux_rank) VALUES ($1, $2, $3, $4, $5, $6)
         ON CONFLICT (domain) DO UPDATE SET
           name = EXCLUDED.name, category = EXCLUDED.category, source = EXCLUDED.source, crux_rank = EXCLUDED.crux_rank,
           kinds = ARRAY(SELECT DISTINCT unnest(product.kinds || EXCLUDED.kinds) ORDER BY 1)`,
        [name, domain, category, kinds, source, cruxRank],
      );
    },
    async upsertPage(productId, url, pickedBy) {
      const { rows } = await db.query(
        `INSERT INTO page (product_id, url, picked_by) VALUES ($1, $2, $3)
         ON CONFLICT (product_id, url) DO UPDATE SET url = EXCLUDED.url
         RETURNING id`,
        [productId, url, pickedBy],
      );
      return rows[0].id;
    },
    async deleteRunVersions(runId, pageId) {
      await db.query(
        `DELETE FROM screen_version v USING screen s
          WHERE v.screen_id = s.id AND s.page_id = $2 AND v.run_id = $1`,
        [runId, pageId],
      );
    },
    async upsertScreen(pageId, viewport, tileIndex) {
      const { rows } = await db.query(
        `INSERT INTO screen (page_id, viewport, tile_index) VALUES ($1, $2, $3)
         ON CONFLICT (page_id, viewport, tile_index) DO UPDATE SET tile_index = EXCLUDED.tile_index
         RETURNING id`,
        [pageId, viewport, tileIndex],
      );
      return rows[0].id;
    },
    // The Screen's newest Version, or null when it has none.
    async latestScreenVersion(screenId) {
      const { rows } = await db.query(
        `SELECT id, perceptual_hash FROM screen_version WHERE screen_id = $1
          ORDER BY captured_at DESC, id DESC LIMIT 1`,
        [screenId],
      );
      return rows[0] ? { id: rows[0].id, perceptualHash: rows[0].perceptual_hash } : null;
    },
    async markScreenVersionSeen(versionId) {
      await db.query('UPDATE screen_version SET last_seen_at = now() WHERE id = $1', [versionId]);
    },
    async addScreenVersion({ screenId, runId, imageKey, perceptualHash, tileText, thaiRatio }) {
      await db.query(
        `INSERT INTO screen_version (screen_id, run_id, image_key_full, perceptual_hash, tile_text, thai_ratio)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [screenId, runId, imageKey, perceptualHash, tileText, thaiRatio],
      );
    },
  };
}
