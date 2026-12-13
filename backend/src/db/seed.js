import { pool } from './pool.js';
import { initDatabase } from './init.js';
import { SITE_CONTENT_SEED, PORTFOLIO_RECORDS_SEED } from './seedData.js';

export async function seedDatabase() {
  await initDatabase();

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    // Insert site_content idempotently: never overwrite admin-edited values on repeated runs
    let insertedSite = 0;
    for (const item of SITE_CONTENT_SEED) {
      const res = await client.query(
        `INSERT INTO site_content (content_key, section_group, label, content_type, content_value)
         VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT (content_key) DO NOTHING`,
        [item.contentKey, item.sectionGroup, item.label, item.contentType, item.contentValue]
      );
      insertedSite += res.rowCount;
    }

    // Insert portfolio_records idempotently using unique seed_key
    let insertedRecords = 0;
    for (const rec of PORTFOLIO_RECORDS_SEED) {
      const res = await client.query(
        `INSERT INTO portfolio_records (seed_key, section_key, title, data, image_path, display_order)
         VALUES ($1, $2, $3, $4::jsonb, $5, $6)
         ON CONFLICT (seed_key) DO NOTHING`,
        [
          rec.seedKey,
          rec.sectionKey,
          rec.title,
          JSON.stringify(rec.data || {}),
          rec.imagePath || null,
          rec.displayOrder ?? 0,
        ]
      );
      insertedRecords += res.rowCount;
    }

    await client.query('COMMIT');

    const countRes = await client.query(
      'SELECT section_key, COUNT(*)::int AS count FROM portfolio_records GROUP BY section_key ORDER BY section_key'
    );
    console.log(`[SEED] Site content inserted (new): ${insertedSite} / ${SITE_CONTENT_SEED.length}`);
    console.log(`[SEED] Portfolio records inserted (new): ${insertedRecords} / ${PORTFOLIO_RECORDS_SEED.length}`);
    console.log('[SEED] Current DB record counts by section:');
    for (const row of countRes.rows) {
      console.log(`  - ${row.section_key}: ${row.count}`);
    }
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

if (import.meta.url === `file://${process.argv[1]}` || process.argv[1]?.endsWith('seed.js')) {
  seedDatabase()
    .then(() => pool.end())
    .catch((err) => {
      console.error('[SEED] Failed:', err);
      process.exit(1);
    });
}
