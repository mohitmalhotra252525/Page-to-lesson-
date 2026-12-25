PRAGMA foreign_keys=ON;
CREATE TABLE IF NOT EXISTS parents (
 id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE, name TEXT NOT NULL, password TEXT NOT NULL, recovery TEXT NOT NULL,
 created INTEGER NOT NULL, retention_days INTEGER NOT NULL DEFAULT 90 CHECK(retention_days IN (30,90,180)),
 notify_lessons INTEGER NOT NULL DEFAULT 0 CHECK(notify_lessons IN (0,1)), notify_limits INTEGER NOT NULL DEFAULT 0 CHECK(notify_limits IN (0,1)),
 notify_plan INTEGER NOT NULL DEFAULT 0 CHECK(notify_plan IN (0,1)), plan TEXT NOT NULL DEFAULT 'free' CHECK(plan IN ('free','plus','premium')),
 plan_until INTEGER, cancel_at_end INTEGER NOT NULL DEFAULT 0 CHECK(cancel_at_end IN (0,1))
);
CREATE TABLE IF NOT EXISTS parent_sessions (token TEXT PRIMARY KEY, parent_id TEXT NOT NULL REFERENCES parents(id) ON DELETE CASCADE, expires INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS idx_parent_sessions ON parent_sessions(parent_id);
CREATE TABLE IF NOT EXISTS children (
 id TEXT PRIMARY KEY, parent_id TEXT NOT NULL REFERENCES parents(id) ON DELETE CASCADE,
 nickname TEXT NOT NULL, age_band TEXT NOT NULL CHECK(age_band IN ('unset','5-7','8-10','11-13','14-17')),
 level TEXT NOT NULL CHECK(level IN ('unset','beginner','developing','independent')), language TEXT NOT NULL CHECK(language IN ('source','en','hi')),
 avatar TEXT NOT NULL CHECK(avatar IN ('star','leaf','planet','kite')), paused INTEGER NOT NULL DEFAULT 0 CHECK(paused IN (0,1)),
 daily_limit INTEGER NOT NULL DEFAULT 3 CHECK(daily_limit BETWEEN 1 AND 30), session_minutes INTEGER NOT NULL DEFAULT 25 CHECK(session_minutes BETWEEN 5 AND 90), created INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_children_parent ON children(parent_id);
CREATE TABLE IF NOT EXISTS consents (
 id INTEGER PRIMARY KEY, child_id TEXT NOT NULL REFERENCES children(id) ON DELETE CASCADE,
 document TEXT NOT NULL, action TEXT NOT NULL CHECK(action IN ('granted','withdrawn')), at INTEGER NOT NULL, method TEXT NOT NULL CHECK(method='sandbox_parent_attestation')
);
CREATE INDEX IF NOT EXISTS idx_consent_child ON consents(child_id,id DESC);
CREATE TABLE IF NOT EXISTS child_grants (
 token TEXT PRIMARY KEY, child_id TEXT NOT NULL REFERENCES children(id) ON DELETE CASCADE, expires INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_grants_child ON child_grants(child_id);
CREATE TABLE IF NOT EXISTS usage (
 child_id TEXT NOT NULL REFERENCES children(id) ON DELETE CASCADE, local_day TEXT NOT NULL, started INTEGER NOT NULL CHECK(started>=0), PRIMARY KEY(child_id,local_day)
);
CREATE TABLE IF NOT EXISTS lessons (
 id TEXT PRIMARY KEY, child_id TEXT NOT NULL REFERENCES children(id) ON DELETE CASCADE,
 player_key TEXT NOT NULL, fingerprint TEXT, title TEXT NOT NULL, subject TEXT, topic TEXT,
 started INTEGER NOT NULL, expires INTEGER NOT NULL, ended INTEGER,
 source TEXT NOT NULL CHECK(source IN ('managed','imported')), report TEXT CHECK(report IS NULL OR json_valid(report)), UNIQUE(child_id,player_key)
);
CREATE INDEX IF NOT EXISTS idx_lessons_child ON lessons(child_id,started DESC);
CREATE TABLE IF NOT EXISTS orders (
 id TEXT PRIMARY KEY, parent_id TEXT NOT NULL REFERENCES parents(id) ON DELETE CASCADE, plan TEXT NOT NULL CHECK(plan IN ('plus','premium')),
 status TEXT NOT NULL CHECK(status IN ('pending','paid','failed')), created INTEGER NOT NULL, expires INTEGER NOT NULL,
 receipt TEXT UNIQUE
);
CREATE INDEX IF NOT EXISTS idx_orders_parent ON orders(parent_id);
CREATE TABLE IF NOT EXISTS audit (
 id INTEGER PRIMARY KEY, parent_id TEXT REFERENCES parents(id) ON DELETE SET NULL, action TEXT NOT NULL, at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_audit_parent ON audit(parent_id,at DESC);
CREATE TABLE IF NOT EXISTS notices (
 id INTEGER PRIMARY KEY, parent_id TEXT NOT NULL REFERENCES parents(id) ON DELETE CASCADE,
 child_id TEXT REFERENCES children(id) ON DELETE CASCADE, kind TEXT NOT NULL CHECK(kind IN ('lesson','limit','plan')), dedup TEXT NOT NULL, at INTEGER NOT NULL,
 UNIQUE(parent_id,dedup)
);

CREATE TABLE IF NOT EXISTS child_pairings (
 public_id TEXT PRIMARY KEY,
 child_id TEXT UNIQUE REFERENCES children(id) ON DELETE CASCADE,
 device_key TEXT UNIQUE,
 code_hash TEXT,
 expires INTEGER NOT NULL DEFAULT 0,
 grant_hash TEXT,
 created INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_pairing_expiry ON child_pairings(expires) WHERE child_id IS NULL;
