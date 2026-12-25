-- Cloudflare D1 schema for public, zero-gatekeeping community recipe alterations
CREATE TABLE IF NOT EXISTS alterations (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL,
  title TEXT NOT NULL,
  author TEXT NOT NULL DEFAULT 'Anonymous',
  created_at TEXT NOT NULL,
  color TEXT NOT NULL DEFAULT 'fuchsia',
  tried_count INTEGER NOT NULL DEFAULT 0,
  agreed_public_free INTEGER NOT NULL CHECK (agreed_public_free = 1),
  license TEXT NOT NULL DEFAULT 'CC0-1.0',
  changes_json TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_alterations_slug ON alterations (slug);
