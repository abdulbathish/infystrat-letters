import Database from "better-sqlite3";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";

export type DB = Database.Database;

/** Ordered schema changes. Never edit a released entry; add a new one. */
const migrations: string[] = [
  `
  CREATE TABLE users (
    email       TEXT PRIMARY KEY,
    name        TEXT NOT NULL DEFAULT '',
    is_admin    INTEGER NOT NULL DEFAULT 0,
    is_creator  INTEGER NOT NULL DEFAULT 0,
    active      INTEGER NOT NULL DEFAULT 1,
    created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    last_login  TEXT
  );

  CREATE TABLE roles (
    id            INTEGER PRIMARY KEY,
    code          TEXT NOT NULL UNIQUE,
    title         TEXT NOT NULL,
    holder_name   TEXT NOT NULL DEFAULT '',
    holder_email  TEXT NOT NULL DEFAULT '',
    active        INTEGER NOT NULL DEFAULT 1,
    sort          INTEGER NOT NULL DEFAULT 0,
    updated_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
  );

  CREATE TABLE sessions (
    token_hash  TEXT PRIMARY KEY,
    email       TEXT NOT NULL,
    name        TEXT NOT NULL DEFAULT '',
    created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    expires_at  TEXT NOT NULL
  );
  CREATE INDEX sessions_email ON sessions(email);

  CREATE TABLE audit (
    id      INTEGER PRIMARY KEY,
    at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    actor   TEXT NOT NULL,
    action  TEXT NOT NULL,
    detail  TEXT NOT NULL DEFAULT ''
  );

  INSERT INTO roles (code, title, sort) VALUES
    ('CEO',  'Chief Executive Officer', 10),
    ('MD',   'Managing Director', 20),
    ('CFO',  'Chief Financial Officer', 30),
    ('CTO',  'Chief Technology Officer', 40),
    ('CHRO', 'Chief Human Resources Officer', 50),
    ('HR',   'Head of Human Resources', 60),
    ('OPS',  'Head of Operations', 70);
  `,
  `
  CREATE TABLE letters (
    id            INTEGER PRIMARY KEY,
    reference     TEXT NOT NULL UNIQUE,
    department    TEXT NOT NULL,
    title         TEXT NOT NULL,
    content       TEXT NOT NULL,          -- JSON of the form fields
    role_code     TEXT NOT NULL,
    role_title    TEXT NOT NULL,
    signer_name   TEXT NOT NULL,
    signer_email  TEXT NOT NULL,
    creator_email TEXT NOT NULL,
    status        TEXT NOT NULL DEFAULT 'draft'
                  CHECK (status IN ('draft','pending','completed','declined','cancelled')),
    pdf           BLOB,
    placement     TEXT,                   -- JSON: where the fields go
    envelope_id   TEXT,
    last_error    TEXT NOT NULL DEFAULT '',
    created_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    sent_at       TEXT,
    completed_at  TEXT
  );
  CREATE INDEX letters_creator ON letters(creator_email, id DESC);
  CREATE INDEX letters_envelope ON letters(envelope_id);

  CREATE TABLE ref_counters (
    department  TEXT NOT NULL,
    year        INTEGER NOT NULL,
    last        INTEGER NOT NULL,
    PRIMARY KEY (department, year)
  );
  `,
  // 3: what InfyStrat Sign reports back through its webhook.
  `
  ALTER TABLE letters ADD COLUMN opened_at TEXT;
  ALTER TABLE letters ADD COLUMN signed_pdf BLOB;
  `,
  // 4: watermarked page images shown on the letter page, so the clean unsigned PDF is never served.
  `
  CREATE TABLE letter_previews (
    letter_id INTEGER NOT NULL REFERENCES letters(id) ON DELETE CASCADE,
    page      INTEGER NOT NULL,
    png       BLOB NOT NULL,
    PRIMARY KEY (letter_id, page)
  );
  `,
];

export function openDb(path: string): DB {
  if (path !== ":memory:") mkdirSync(dirname(path), { recursive: true });
  const db = new Database(path);
  db.pragma("journal_mode = WAL");
  db.pragma("foreign_keys = ON");
  db.pragma("busy_timeout = 5000");
  migrate(db);
  return db;
}

export function migrate(db: DB): void {
  const current = db.pragma("user_version", { simple: true }) as number;
  for (let v = current; v < migrations.length; v++) {
    db.transaction(() => {
      db.exec(migrations[v]!);
      db.pragma(`user_version = ${v + 1}`);
    })();
  }
}
