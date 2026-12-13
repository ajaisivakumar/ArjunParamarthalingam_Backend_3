import { query } from '../db/pool.js';
import { ALLOWED_SECTIONS } from './publicContentController.js';
import { normalizeImagePath } from '../utils/imagePaths.js';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_TITLE_LENGTH = 500;
const MAX_CONTENT_LENGTH = 200_000;

function isValidText(value, maxLength) {
  return typeof value === 'string' &&
    value.length <= maxLength &&
    !value.includes('\u0000');
}

function mapRecord(row) {
  return {
    id: row.id,
    sectionKey: row.section_key,
    title: row.title,
    data: row.data || {},
    imagePath: normalizeImagePath(row.image_path),
    displayOrder: row.display_order,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export async function getAdminOverview(_req, res) {
  try {
    const [countsRes, siteRes, pubBreakdownRes] = await Promise.all([
      query('SELECT section_key, COUNT(*)::int AS count FROM portfolio_records GROUP BY section_key'),
      query('SELECT COUNT(*)::int AS count FROM site_content'),
      query("SELECT COALESCE(data->>'category', 'other') AS category, COUNT(*)::int AS count FROM portfolio_records WHERE section_key = 'publications' GROUP BY 1"),
    ]);

    const sectionCounts = {};
    for (const key of ALLOWED_SECTIONS) {
      sectionCounts[key] = 0;
    }
    let totalRecords = 0;
    for (const row of countsRes.rows) {
      sectionCounts[row.section_key] = row.count;
      totalRecords += row.count;
    }

    const publicationBreakdown = {};
    for (const row of pubBreakdownRes.rows) {
      publicationBreakdown[row.category] = row.count;
    }

    return res.json({
      sectionCounts,
      publicationBreakdown,
      totalRecords,
      siteContentCount: siteRes.rows[0]?.count || 0,
    });
  } catch (err) {
    console.error('[ADMIN] getAdminOverview error:', err.message);
    return res.status(500).json({ error: 'Failed to load admin overview.' });
  }
}

export async function listSectionRecords(req, res) {
  try {
    const section = String(req.params.section || '');
    if (!ALLOWED_SECTIONS.has(section)) {
      return res.status(400).json({ error: `Invalid section key: ${section}` });
    }

    const result = await query(
      'SELECT id, section_key, title, data, image_path, display_order, created_at, updated_at FROM portfolio_records WHERE section_key = $1 ORDER BY display_order ASC, created_at ASC',
      [section]
    );

    return res.json({
      section,
      records: result.rows.map(mapRecord),
    });
  } catch (err) {
    console.error('[ADMIN] listSectionRecords error:', err.message);
    return res.status(500).json({ error: 'Failed to load section records.' });
  }
}

export async function createSectionRecord(req, res) {
  try {
    const section = String(req.params.section || '');
    if (!ALLOWED_SECTIONS.has(section)) {
      return res.status(400).json({ error: `Invalid section key: ${section}` });
    }

    const { title, data, imagePath, displayOrder } = req.body || {};
    if (!isValidText(title, MAX_TITLE_LENGTH) || !title.trim()) {
      return res.status(400).json({ error: 'Title is required.' });
    }
    if (data !== undefined && (typeof data !== 'object' || data === null || Array.isArray(data))) {
      return res.status(400).json({ error: 'Record data must be an object.' });
    }

    let orderValue = Number.isInteger(displayOrder) ? displayOrder : null;
    if (orderValue !== null && (orderValue < 0 || orderValue > 1_000_000)) {
      return res.status(400).json({ error: 'Display order must be between 0 and 1000000.' });
    }
    if (orderValue === null) {
      const maxRes = await query(
        'SELECT COALESCE(MAX(display_order), 0)::int AS max_order FROM portfolio_records WHERE section_key = $1',
        [section]
      );
      orderValue = (maxRes.rows[0]?.max_order || 0) + 1;
    }

    const cleanImage =
      typeof imagePath === 'string' && imagePath.trim()
        ? normalizeImagePath(imagePath.trim())
        : null;

    const inserted = await query(
      `INSERT INTO portfolio_records (section_key, title, data, image_path, display_order)
       VALUES ($1, $2, $3::jsonb, $4, $5)
       RETURNING id, section_key, title, data, image_path, display_order, created_at, updated_at`,
      [section, title.trim(), JSON.stringify(data || {}), cleanImage, orderValue]
    );

    return res.status(201).json({
      record: mapRecord(inserted.rows[0]),
    });
  } catch (err) {
    console.error('[ADMIN] createSectionRecord error:', err.message);
    return res.status(500).json({ error: 'Failed to create record.' });
  }
}

export async function updateSectionRecord(req, res) {
  try {
    const section = String(req.params.section || '');
    const id = String(req.params.id || '');

    if (!ALLOWED_SECTIONS.has(section)) {
      return res.status(400).json({ error: `Invalid section key: ${section}` });
    }
    if (!UUID_RE.test(id)) {
      return res.status(400).json({ error: 'Invalid record identifier.' });
    }

    const { title, data, imagePath, displayOrder } = req.body || {};
    if (!isValidText(title, MAX_TITLE_LENGTH) || !title.trim()) {
      return res.status(400).json({ error: 'Title is required.' });
    }
    if (data !== undefined && (typeof data !== 'object' || data === null || Array.isArray(data))) {
      return res.status(400).json({ error: 'Record data must be an object.' });
    }

    const orderValue = Number.isFinite(Number(displayOrder)) ? Math.trunc(Number(displayOrder)) : 0;
    if (orderValue < 0 || orderValue > 1_000_000) {
      return res.status(400).json({ error: 'Display order must be between 0 and 1000000.' });
    }
    const cleanImage =
      typeof imagePath === 'string' && imagePath.trim()
        ? normalizeImagePath(imagePath.trim())
        : null;

    const updated = await query(
      `UPDATE portfolio_records
       SET title = $1,
           data = $2::jsonb,
           image_path = $3,
           display_order = $4,
           updated_at = NOW()
       WHERE id = $5 AND section_key = $6
       RETURNING id, section_key, title, data, image_path, display_order, created_at, updated_at`,
      [title.trim(), JSON.stringify(data || {}), cleanImage, orderValue, id, section]
    );

    if (updated.rowCount === 0) {
      return res.status(404).json({ error: 'Record not found.' });
    }

    return res.json({
      record: mapRecord(updated.rows[0]),
    });
  } catch (err) {
    console.error('[ADMIN] updateSectionRecord error:', err.message);
    return res.status(500).json({ error: 'Failed to update record.' });
  }
}

export async function deleteSectionRecord(req, res) {
  try {
    const section = String(req.params.section || '');
    const id = String(req.params.id || '');

    if (!ALLOWED_SECTIONS.has(section)) {
      return res.status(400).json({ error: `Invalid section key: ${section}` });
    }
    if (!UUID_RE.test(id)) {
      return res.status(400).json({ error: 'Invalid record identifier.' });
    }

    const deleted = await query(
      'DELETE FROM portfolio_records WHERE id = $1 AND section_key = $2 RETURNING id',
      [id, section]
    );

    if (deleted.rowCount === 0) {
      return res.status(404).json({ error: 'Record not found.' });
    }

    return res.json({ deleted: true, id });
  } catch (err) {
    console.error('[ADMIN] deleteSectionRecord error:', err.message);
    return res.status(500).json({ error: 'Failed to delete record.' });
  }
}

export async function listSiteContent(_req, res) {
  try {
    const result = await query(
      'SELECT id, content_key, section_group, label, content_type, content_value, updated_at FROM site_content ORDER BY section_group ASC, content_key ASC'
    );
    return res.json({
      items: result.rows.map((r) => ({
        id: r.id,
        contentKey: r.content_key,
        sectionGroup: r.section_group,
        label: r.label,
        contentType: r.content_type,
        contentValue: r.content_value,
        updatedAt: r.updated_at,
      })),
    });
  } catch (err) {
    console.error('[ADMIN] listSiteContent error:', err.message);
    return res.status(500).json({ error: 'Failed to load site content.' });
  }
}

export async function updateSiteContent(req, res) {
  try {
    const key = String(req.params.key || '').trim();
    if (!key) {
      return res.status(400).json({ error: 'Content key is required.' });
    }

    const { contentValue } = req.body || {};
    if (!isValidText(contentValue, MAX_CONTENT_LENGTH)) {
      return res.status(400).json({ error: 'Content value must be a string.' });
    }

    const updated = await query(
      `UPDATE site_content
       SET content_value = $1,
           updated_at = NOW()
       WHERE content_key = $2
       RETURNING id, content_key, section_group, label, content_type, content_value, updated_at`,
      [contentValue, key]
    );

    if (updated.rowCount === 0) {
      return res.status(404).json({ error: `Site content key not found: ${key}` });
    }

    const r = updated.rows[0];
    return res.json({
      item: {
        id: r.id,
        contentKey: r.content_key,
        sectionGroup: r.section_group,
        label: r.label,
        contentType: r.content_type,
        contentValue: r.content_value,
        updatedAt: r.updated_at,
      },
    });
  } catch (err) {
    console.error('[ADMIN] updateSiteContent error:', err.message);
    return res.status(500).json({ error: 'Failed to update site content.' });
  }
}
