// Writes one seed list builder Product to Postgres.
// Inserts the Product, or updates the one with the same domain.
export async function saveSeedProduct(db, { domain, name, category, kinds, source, cruxRank }) {
  await db.query(
    `INSERT INTO product (name, domain, category, kinds, source, crux_rank) VALUES ($1, $2, $3, $4, $5, $6)
     ON CONFLICT (domain) DO UPDATE SET
       name = EXCLUDED.name, category = EXCLUDED.category, source = EXCLUDED.source, crux_rank = EXCLUDED.crux_rank,
       kinds = ARRAY(SELECT DISTINCT unnest(product.kinds || EXCLUDED.kinds) ORDER BY 1)`,
    [name, domain, category, kinds, source, cruxRank],
  );
}
