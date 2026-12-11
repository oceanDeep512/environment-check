-- Fingerprint uniqueness and visit history
CREATE TABLE IF NOT EXISTS fingerprints (
  hash TEXT PRIMARY KEY NOT NULL,
  first_seen INTEGER NOT NULL,
  last_seen INTEGER NOT NULL,
  hits INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS visits (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ts INTEGER NOT NULL,
  fp_hash TEXT NOT NULL,
  ip_hash TEXT,
  country TEXT,
  asn INTEGER,
  user_agent TEXT,
  consistency_score REAL,
  FOREIGN KEY (fp_hash) REFERENCES fingerprints(hash)
);

CREATE INDEX IF NOT EXISTS idx_visits_fp ON visits(fp_hash);
CREATE INDEX IF NOT EXISTS idx_visits_ts ON visits(ts);

CREATE TABLE IF NOT EXISTS meta (
  key TEXT PRIMARY KEY NOT NULL,
  value TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);
