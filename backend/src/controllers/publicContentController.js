import { query } from '../db/pool.js';
import { normalizeImagePath } from '../utils/imagePaths.js';

export const ALLOWED_SECTIONS = new Set([
  'qualifications',
  'experience',
  'subjects',
  'research_areas',
  'publications',
  'funded_projects',
  'research_profiles',
  'achievements',
  'workshops_attended',
  'workshops_organized',
  'seminars',
  'evaluations',
  'mentorship',
  'memberships',
  'reviewer_roles',
  'responsibilities',
]);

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

function buildEmptySections() {
  const obj = {};
  for (const key of ALLOWED_SECTIONS) {
    obj[key] = [];
  }
  return obj;
}

function computeCounts(recordsBySection) {
  const pubs = recordsBySection.publications || [];
  const journalsAndPatents = pubs.filter((p) => p.data?.category === 'journal').length;
  const internationalConferences = pubs.filter((p) => p.data?.category === 'international-conference').length;
  const nationalConferences = pubs.filter((p) => p.data?.category === 'national-conference').length;

  return {
    qualifications: (recordsBySection.qualifications || []).length,
    experience: (recordsBySection.experience || []).length,
    subjects: (recordsBySection.subjects || []).length,
    researchAreas: (recordsBySection.research_areas || []).length,
    publicationsTotal: pubs.length,
    journalsAndPatents,
    internationalConferences,
    nationalConferences,
    fundedProjects: (recordsBySection.funded_projects || []).length,
    researchProfiles: (recordsBySection.research_profiles || []).length,
    achievements: (recordsBySection.achievements || []).length,
    workshopsAttended: (recordsBySection.workshops_attended || []).length,
    workshopsOrganized: (recordsBySection.workshops_organized || []).length,
    seminars: (recordsBySection.seminars || []).length,
    evaluations: (recordsBySection.evaluations || []).length,
    mentorship: (recordsBySection.mentorship || []).length,
    memberships: (recordsBySection.memberships || []).length,
    reviewerRoles: (recordsBySection.reviewer_roles || []).length,
    responsibilities: (recordsBySection.responsibilities || []).length,
  };
}

export async function healthCheck(_req, res) {
  try {
    const result = await query(`
      SELECT
        to_regclass('site_content') IS NOT NULL AS has_site_content,
        to_regclass('portfolio_records') IS NOT NULL AS has_portfolio_records
    `);
    if (!result.rows[0].has_site_content || !result.rows[0].has_portfolio_records) {
      return res.status(503).json({
        ok: false,
        status: 'degraded',
        database: 'connected',
        schema: 'missing',
      });
    }

    return res.json({
      ok: true,
      status: 'healthy',
      database: 'connected',
      schema: 'ready',
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    console.error('[HEALTH] DB/schema check failed:', err.message);
    return res.status(503).json({
      ok: false,
      status: 'degraded',
      database: 'disconnected',
    });
  }
}

export async function getAllPublicContent(_req, res) {
  try {
    const [siteRes, recRes] = await Promise.all([
      query('SELECT content_key, section_group, label, content_type, content_value, updated_at FROM site_content ORDER BY section_group, content_key'),
      query('SELECT id, section_key, title, data, image_path, display_order, created_at, updated_at FROM portfolio_records ORDER BY section_key ASC, display_order ASC, created_at ASC'),
    ]);

    const siteContent = {};
    for (const row of siteRes.rows) {
      siteContent[row.content_key] = row.content_value;
    }

    const records = buildEmptySections();
    for (const row of recRes.rows) {
      if (!records[row.section_key]) {
        records[row.section_key] = [];
      }
      records[row.section_key].push(mapRecord(row));
    }

    const counts = computeCounts(records);

    return res.json({
      siteContent,
      records,
      counts,
    });
  } catch (err) {
    console.error('[PUBLIC] getAllPublicContent failed:', err.message);
    return res.status(500).json({ error: 'Unable to load portfolio content.' });
  }
}

const SECTION_ALIASES = {
  homepage: ['qualifications', 'experience', 'research_areas', 'publications', 'achievements', 'workshops_attended', 'workshops_organized', 'responsibilities', 'research_profiles', 'funded_projects', 'subjects'],
  about: ['subjects', 'qualifications', 'experience'],
  qualifications: ['qualifications'],
  education: ['qualifications'],
  experience: ['experience'],
  research: ['research_areas', 'funded_projects', 'publications'],
  publications: ['publications'],
  conferences: ['publications'],
  achievements: ['achievements'],
  workshops: ['workshops_attended', 'workshops_organized'],
  projects: ['funded_projects'],
  'funded-projects': ['funded_projects'],
  profiles: ['research_profiles'],
  'research-profiles': ['research_profiles'],
  'academic-activities': ['seminars', 'evaluations'],
  seminars: ['seminars'],
  evaluations: ['evaluations'],
  mentorship: ['mentorship'],
  memberships: ['memberships'],
  reviewer: ['reviewer_roles'],
  reviewer_roles: ['reviewer_roles'],
  responsibilities: ['responsibilities'],
  subjects: ['subjects'],
  research_areas: ['research_areas'],
  workshops_attended: ['workshops_attended'],
  workshops_organized: ['workshops_organized'],
};

export async function getSectionPublicContent(req, res) {
  try {
    const rawSection = String(req.params.section || '').toLowerCase();
    const mappedKeys = SECTION_ALIASES[rawSection] || (ALLOWED_SECTIONS.has(rawSection) ? [rawSection] : null);

    if (!mappedKeys) {
      return res.status(404).json({ error: `Unknown content section: ${rawSection}` });
    }

    const [siteRes, recRes] = await Promise.all([
      query('SELECT content_key, content_value FROM site_content'),
      query(
        'SELECT id, section_key, title, data, image_path, display_order, created_at, updated_at FROM portfolio_records WHERE section_key = ANY($1::text[]) ORDER BY display_order ASC, created_at ASC',
        [mappedKeys]
      ),
    ]);

    const siteContent = {};
    for (const row of siteRes.rows) {
      siteContent[row.content_key] = row.content_value;
    }

    const records = {};
    for (const key of mappedKeys) {
      records[key] = [];
    }
    for (const row of recRes.rows) {
      records[row.section_key].push(mapRecord(row));
    }

    return res.json({
      section: rawSection,
      siteContent,
      records,
    });
  } catch (err) {
    console.error('[PUBLIC] getSectionPublicContent failed:', err.message);
    return res.status(500).json({ error: 'Unable to load section content.' });
  }
}
