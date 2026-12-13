-- Neon PostgreSQL Schema for Dr. P. Arjun Academic Portfolio CMS
-- Minimal, maintainable two-table design storing only portfolio content and academic records.

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. Editable website-level text & metadata
CREATE TABLE IF NOT EXISTS site_content (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  content_key TEXT UNIQUE NOT NULL,
  section_group TEXT NOT NULL DEFAULT 'general',
  label TEXT NOT NULL,
  content_type TEXT NOT NULL DEFAULT 'text' CHECK (content_type IN ('text', 'textarea', 'json')),
  content_value TEXT NOT NULL DEFAULT '',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Academic & portfolio records across all sections
CREATE TABLE IF NOT EXISTS portfolio_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  seed_key TEXT UNIQUE,
  section_key TEXT NOT NULL,
  title TEXT NOT NULL,
  data JSONB NOT NULL DEFAULT '{}'::jsonb,
  image_path TEXT,
  display_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_portfolio_records_section_order
  ON portfolio_records (section_key, display_order ASC, created_at ASC);

CREATE INDEX IF NOT EXISTS idx_site_content_group
  ON site_content (section_group, content_key ASC);
