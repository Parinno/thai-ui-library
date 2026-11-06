// Writes Products, Pages, Screens, Screen Versions and Runs to Postgres.
export function createStore(db) {
  return {
    async startRun(options) {
      const { rows } = await db.query('INSERT INTO run (options) VALUES ($1) RETURNING id', [options]);
      return rows[0].id;
    },
    async recordProgress(runId, domain, stage, state) {
      await db.query(
        `UPDATE run SET progress = jsonb_set(progress, ARRAY[$2::text], coalesce(progress->$2, '{}') || jsonb_build_object($3::text, $4::text))
          WHERE id = $1`,
        [runId, domain, stage, state],
      );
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
    async upsertPage(productId, url, pickedBy) {
      const { rows } = await db.query(
        `INSERT INTO page (product_id, url, picked_by) VALUES ($1, $2, $3)
         ON CONFLICT (product_id, url) DO UPDATE SET url = EXCLUDED.url
         RETURNING id`,
        [productId, url, pickedBy],
      );
      return rows[0].id;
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
