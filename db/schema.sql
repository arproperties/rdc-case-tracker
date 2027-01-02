-- RDC Case Tracker — PostgreSQL 14+ schema.
-- Apply with:  npm run db:init      (safe to run again; it only creates what is missing)

CREATE TABLE IF NOT EXISTS users (
  id            SERIAL PRIMARY KEY,
  username      TEXT NOT NULL UNIQUE CHECK (username ~ '^[A-Za-z0-9._-]{3,50}$'),
  name          TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  role          TEXT NOT NULL DEFAULT 'viewer' CHECK (role IN ('admin', 'viewer')),
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_login    TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS sessions (
  id         TEXT PRIMARY KEY,                -- random token, stored as a SHA-256 hash
  user_id    INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  csrf       TEXT NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_sessions_expires ON sessions (expires_at);

-- One row per dispute: all case numbers with one other party about one matter.
CREATE TABLE IF NOT EXISTS disputes (
  id         TEXT PRIMARY KEY CHECK (id ~ '^[A-Za-z0-9_-]{1,64}$'),
  title      TEXT NOT NULL DEFAULT '',        -- the other party's name
  unit       TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- One row per RDC case number.
CREATE TABLE IF NOT EXISTS cases (
  case_no           TEXT PRIMARY KEY CHECK (case_no ~ '^[0-9]{2}/[0-9]{5}/[0-9]{4}$'),
  type              TEXT NOT NULL CHECK (type IN ('Conciliation', 'First Instance', 'Appeal', 'Reconsideration', 'Objection',
                                                 'Enforcement', 'Offer And Deposit', 'Payment Writ', 'Petition Order', 'Grievance')),
  category          TEXT NOT NULL DEFAULT 'Residential' CHECK (category IN ('Residential', 'Commercial', 'Industrial')),
  status            TEXT NOT NULL DEFAULT 'Active' CHECK (status IN ('Active', 'Pending', 'On Hold', 'PendingForPayment', 'Draft',
                                                                    'Closed', 'Cancel', 'Rejected', 'Deleted')),
  dispute_id        TEXT NOT NULL REFERENCES disputes(id) ON UPDATE CASCADE,
  -- The case this one follows. Set only when the portal or a user confirmed it.
  parent_case_no    TEXT REFERENCES cases(case_no) ON UPDATE CASCADE ON DELETE SET NULL
                    CHECK (parent_case_no IS DISTINCT FROM case_no),
  party             TEXT NOT NULL DEFAULT '',
  parties_on_portal TEXT NOT NULL DEFAULT '',
  unit              TEXT NOT NULL DEFAULT '',
  submitted_date    DATE,
  activated_date    DATE,
  verdict_no        TEXT NOT NULL DEFAULT '',
  in_saifsys        BOOLEAN NOT NULL DEFAULT false,
  flag              TEXT NOT NULL DEFAULT '',     -- needs-attention text
  notes             TEXT NOT NULL DEFAULT '',
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_by        TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS idx_cases_dispute ON cases (dispute_id);
CREATE INDEX IF NOT EXISTS idx_cases_parent ON cases (parent_case_no);

-- The judgment / final decision on a case (at most one per case).
CREATE TABLE IF NOT EXISTS judgments (
  id         SERIAL PRIMARY KEY,
  case_no    TEXT NOT NULL UNIQUE REFERENCES cases(case_no) ON UPDATE CASCADE ON DELETE CASCADE,
  kind       TEXT NOT NULL DEFAULT '',          -- e.g. Final verdict, Settlement agreement
  verdict_no TEXT NOT NULL DEFAULT '',
  date       DATE,
  result     TEXT CHECK (result IN ('Won', 'Lost', 'Settled', 'No settlement')),
  short      TEXT NOT NULL DEFAULT '',          -- one line for the story list
  summary_en TEXT NOT NULL DEFAULT '',
  text_ar    TEXT NOT NULL DEFAULT ''           -- original Arabic (the binding text)
);

-- Court activity copied from the portal.
CREATE TABLE IF NOT EXISTS activity (
  id      SERIAL PRIMARY KEY,
  case_no TEXT NOT NULL REFERENCES cases(case_no) ON UPDATE CASCADE ON DELETE CASCADE,
  date    DATE,
  text    TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_activity_case ON activity (case_no, date);

-- Our own notes and progress.
CREATE TABLE IF NOT EXISTS updates (
  id         SERIAL PRIMARY KEY,
  case_no    TEXT NOT NULL REFERENCES cases(case_no) ON UPDATE CASCADE ON DELETE CASCADE,
  date       DATE NOT NULL,
  text       TEXT NOT NULL,
  "user"     TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_updates_case ON updates (case_no, date);

-- "Related case" lines exactly as the portal shows them (the evidence for parent links).
CREATE TABLE IF NOT EXISTS related_cases (
  case_no    TEXT NOT NULL REFERENCES cases(case_no) ON UPDATE CASCADE ON DELETE CASCADE,
  related_no TEXT NOT NULL CHECK (related_no ~ '^[0-9]{2}/[0-9]{5}/[0-9]{4}$'),
  source     TEXT NOT NULL DEFAULT 'portal' CHECK (source IN ('portal', 'user')),
  PRIMARY KEY (case_no, related_no)
);

-- Small key/value store, e.g. lastScan date of the portal sync.
CREATE TABLE IF NOT EXISTS settings (
  k TEXT PRIMARY KEY,
  v TEXT
);

-- Each person's own mailbox, for the AI chat. Read-only: the app never sends, moves or deletes mail.
-- The password is encrypted with EMAIL_KEY (AES-256-GCM), never stored in plain text.
CREATE TABLE IF NOT EXISTS mail_accounts (
  user_id      INT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  email        TEXT NOT NULL,
  host         TEXT NOT NULL,
  port         INT NOT NULL DEFAULT 993,
  username     TEXT NOT NULL,
  password_enc TEXT NOT NULL,
  connected_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- How each person wants the AI chat to answer (their own words, added to every chat).
CREATE TABLE IF NOT EXISTS chat_prefs (
  user_id      INT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  instructions TEXT NOT NULL DEFAULT '',
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
