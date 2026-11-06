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
    async addScreenVersion({ pageId, viewport, tileIndex, runId, imageKey, tileText, thaiRatio }) {
      const { rows } = await db.query(
        `INSERT INTO screen (page_id, viewport, tile_index) VALUES ($1, $2, $3)
         ON CONFLICT (page_id, viewport, tile_index) DO UPDATE SET tile_index = EXCLUDED.tile_index
         RETURNING id`,
        [pageId, viewport, tileIndex],
      );
      await db.query(
        `INSERT INTO screen_version (screen_id, run_id, image_key_full, tile_text, thai_ratio)
         VALUES ($1, $2, $3, $4, $5)`,
        [rows[0].id, runId, imageKey, tileText, thaiRatio],
      );
    },
  };
}
