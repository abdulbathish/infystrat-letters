import { createHash, randomBytes } from "node:crypto";
import type { DB } from "./db.js";

export interface User {
  email: string;
  name: string;
  is_admin: number;
  is_creator: number;
  active: number;
  created_at: string;
  last_login: string | null;
}

export interface Role {
  id: number;
  code: string;
  title: string;
  holder_name: string;
  holder_email: string;
  active: number;
  sort: number;
  updated_at: string;
}

export interface Session {
  email: string;
  name: string;
  expires_at: string;
}

export interface AuditEntry {
  id: number;
  at: string;
  actor: string;
  action: string;
  detail: string;
}

const now = () => new Date().toISOString();
const hash = (token: string) => createHash("sha256").update(token).digest("hex");

export class Repo {
  constructor(private db: DB) {}

  // ---- users -------------------------------------------------------------

  listUsers(): User[] {
    return this.db.prepare("SELECT * FROM users ORDER BY active DESC, is_admin DESC, email").all() as User[];
  }

  getUser(email: string): User | undefined {
    return this.db.prepare("SELECT * FROM users WHERE email = ?").get(email.toLowerCase()) as User | undefined;
  }

  upsertUser(u: { email: string; name: string; is_admin: boolean; is_creator: boolean; active: boolean }): void {
    this.db
      .prepare(
        `INSERT INTO users (email, name, is_admin, is_creator, active) VALUES (@email, @name, @is_admin, @is_creator, @active)
         ON CONFLICT(email) DO UPDATE SET name = excluded.name, is_admin = excluded.is_admin,
           is_creator = excluded.is_creator, active = excluded.active`,
      )
      .run({
        email: u.email.toLowerCase(),
        name: u.name,
        is_admin: u.is_admin ? 1 : 0,
        is_creator: u.is_creator ? 1 : 0,
        active: u.active ? 1 : 0,
      });
    if (!u.active) this.deleteSessionsFor(u.email);
  }

  recordLogin(email: string, name: string): void {
    this.db
      .prepare("UPDATE users SET last_login = ?, name = CASE WHEN name = '' THEN ? ELSE name END WHERE email = ?")
      .run(now(), name, email.toLowerCase());
  }

  countActiveAdmins(): number {
    return (this.db.prepare("SELECT count(*) n FROM users WHERE active = 1 AND is_admin = 1").get() as { n: number }).n;
  }

  // ---- roles -------------------------------------------------------------

  listRoles(): Role[] {
    return this.db.prepare("SELECT * FROM roles ORDER BY active DESC, sort, code").all() as Role[];
  }

  getRole(id: number): Role | undefined {
    return this.db.prepare("SELECT * FROM roles WHERE id = ?").get(id) as Role | undefined;
  }

  getRoleByCode(code: string): Role | undefined {
    return this.db.prepare("SELECT * FROM roles WHERE code = ?").get(code.toUpperCase()) as Role | undefined;
  }

  createRole(r: { code: string; title: string; holder_name: string; holder_email: string }): number {
    const sort = (this.db.prepare("SELECT coalesce(max(sort), 0) + 10 s FROM roles").get() as { s: number }).s;
    const res = this.db
      .prepare("INSERT INTO roles (code, title, holder_name, holder_email, sort) VALUES (?, ?, ?, ?, ?)")
      .run(r.code.toUpperCase(), r.title, r.holder_name, r.holder_email.toLowerCase(), sort);
    return Number(res.lastInsertRowid);
  }

  updateRole(id: number, r: { title: string; holder_name: string; holder_email: string; active: boolean }): void {
    this.db
      .prepare("UPDATE roles SET title = ?, holder_name = ?, holder_email = ?, active = ?, updated_at = ? WHERE id = ?")
      .run(r.title, r.holder_name, r.holder_email.toLowerCase(), r.active ? 1 : 0, now(), id);
  }

  // ---- sessions ----------------------------------------------------------

  createSession(email: string, name: string, hours: number): string {
    const token = randomBytes(32).toString("base64url");
    const expires = new Date(Date.now() + hours * 3600_000).toISOString();
    this.db
      .prepare("INSERT INTO sessions (token_hash, email, name, expires_at) VALUES (?, ?, ?, ?)")
      .run(hash(token), email.toLowerCase(), name, expires);
    return token;
  }

  getSession(token: string): Session | undefined {
    const s = this.db
      .prepare("SELECT email, name, expires_at FROM sessions WHERE token_hash = ?")
      .get(hash(token)) as Session | undefined;
    if (!s) return undefined;
    if (s.expires_at <= now()) {
      this.deleteSession(token);
      return undefined;
    }
    return s;
  }

  deleteSession(token: string): void {
    this.db.prepare("DELETE FROM sessions WHERE token_hash = ?").run(hash(token));
  }

  deleteSessionsFor(email: string): void {
    this.db.prepare("DELETE FROM sessions WHERE email = ?").run(email.toLowerCase());
  }

  purgeExpiredSessions(): void {
    this.db.prepare("DELETE FROM sessions WHERE expires_at <= ?").run(now());
  }

  // ---- audit -------------------------------------------------------------

  audit(actor: string, action: string, detail: string = ""): void {
    this.db.prepare("INSERT INTO audit (actor, action, detail) VALUES (?, ?, ?)").run(actor, action, detail);
  }

  recentAudit(limit = 50): AuditEntry[] {
    return this.db.prepare("SELECT * FROM audit ORDER BY id DESC LIMIT ?").all(limit) as AuditEntry[];
  }
}

// ---- letters ---------------------------------------------------------------

export type LetterStatus = "draft" | "pending" | "completed" | "declined" | "cancelled";

export interface LetterRow {
  id: number;
  reference: string;
  department: string;
  title: string;
  content: string;
  role_code: string;
  role_title: string;
  signer_name: string;
  signer_email: string;
  creator_email: string;
  status: LetterStatus;
  placement: string | null;
  envelope_id: string | null;
  last_error: string;
  created_at: string;
  sent_at: string | null;
  completed_at: string | null;
  opened_at: string | null;
  has_signed_pdf: number;
}

const LETTER_COLS =
  "id, reference, department, title, content, role_code, role_title, signer_name, signer_email, creator_email, status, placement, envelope_id, last_error, created_at, sent_at, completed_at, opened_at, (signed_pdf IS NOT NULL) AS has_signed_pdf";

export class LetterRepo {
  constructor(private db: DB) {}

  /** Next reference for a department, e.g. HR/LTR/2026/0007. Numbers run per department per year and are never reused. */
  nextReference(department: string, year: number): string {
    const row = this.db
      .prepare(
        `INSERT INTO ref_counters (department, year, last) VALUES (?, ?, 1)
         ON CONFLICT(department, year) DO UPDATE SET last = last + 1 RETURNING last`,
      )
      .get(department, year) as { last: number };
    return `${department}/LTR/${year}/${String(row.last).padStart(2, "0")}`;
  }

  create(l: {
    reference: string;
    department: string;
    title: string;
    content: unknown;
    role_code: string;
    role_title: string;
    signer_name: string;
    signer_email: string;
    creator_email: string;
    pdf: Buffer;
    placement: unknown;
  }): number {
    const res = this.db
      .prepare(
        `INSERT INTO letters (reference, department, title, content, role_code, role_title, signer_name, signer_email, creator_email, pdf, placement)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        l.reference,
        l.department,
        l.title,
        JSON.stringify(l.content),
        l.role_code,
        l.role_title,
        l.signer_name,
        l.signer_email.toLowerCase(),
        l.creator_email.toLowerCase(),
        l.pdf,
        JSON.stringify(l.placement),
      );
    return Number(res.lastInsertRowid);
  }

  get(id: number): LetterRow | undefined {
    return this.db.prepare(`SELECT ${LETTER_COLS} FROM letters WHERE id = ?`).get(id) as LetterRow | undefined;
  }

  pdf(id: number): Buffer | undefined {
    return (this.db.prepare("SELECT pdf FROM letters WHERE id = ?").get(id) as { pdf: Buffer | null } | undefined)?.pdf ?? undefined;
  }

  list(opts: { creator?: string; limit?: number } = {}): LetterRow[] {
    const limit = opts.limit ?? 200;
    if (opts.creator)
      return this.db.prepare(`SELECT ${LETTER_COLS} FROM letters WHERE creator_email = ? ORDER BY id DESC LIMIT ?`).all(opts.creator.toLowerCase(), limit) as LetterRow[];
    return this.db.prepare(`SELECT ${LETTER_COLS} FROM letters ORDER BY id DESC LIMIT ?`).all(limit) as LetterRow[];
  }

  markSent(id: number, envelopeId: string): void {
    this.db
      .prepare("UPDATE letters SET status = 'pending', envelope_id = ?, sent_at = ?, last_error = '' WHERE id = ? AND status = 'draft'")
      .run(envelopeId, new Date().toISOString(), id);
  }

  setError(id: number, message: string): void {
    this.db.prepare("UPDATE letters SET last_error = ? WHERE id = ?").run(message.slice(0, 500), id);
  }

  /** The letter a Sign webhook is about: our externalId is "letters:<id>". */
  forWebhook(externalId: string | null, envelopeId: string): LetterRow | undefined {
    const m = /^letters:(\d+)$/.exec(externalId ?? "");
    const l = m ? this.get(Number(m[1])) : (this.db.prepare(`SELECT ${LETTER_COLS} FROM letters WHERE envelope_id = ?`).get(envelopeId) as LetterRow | undefined);
    // Both ids must agree, so a guessed externalId cannot change another letter.
    return l && l.envelope_id === envelopeId ? l : undefined;
  }

  markOpened(id: number, at: string): void {
    this.db.prepare("UPDATE letters SET opened_at = COALESCE(opened_at, ?) WHERE id = ?").run(at, id);
  }

  /** Moves a sent letter to its final state. Returns false if it was not pending (a repeated or late call). */
  finish(id: number, status: "completed" | "declined" | "cancelled", at: string, note = ""): boolean {
    return (
      this.db
        .prepare("UPDATE letters SET status = ?, completed_at = ?, last_error = ? WHERE id = ? AND status = 'pending'")
        .run(status, at, note.slice(0, 500), id).changes > 0
    );
  }

  saveSignedPdf(id: number, pdf: Buffer): void {
    this.db.prepare("UPDATE letters SET signed_pdf = ? WHERE id = ?").run(pdf, id);
  }

  signedPdf(id: number): Buffer | undefined {
    return (this.db.prepare("SELECT signed_pdf FROM letters WHERE id = ?").get(id) as { signed_pdf: Buffer | null } | undefined)?.signed_pdf ?? undefined;
  }

  savePreviews(id: number, pngs: Buffer[]): void {
    const clear = this.db.prepare("DELETE FROM letter_previews WHERE letter_id = ?");
    const add = this.db.prepare("INSERT INTO letter_previews (letter_id, page, png) VALUES (?, ?, ?)");
    this.db.transaction(() => {
      clear.run(id);
      pngs.forEach((png, i) => add.run(id, i + 1, png));
    })();
  }

  previewCount(id: number): number {
    return (this.db.prepare("SELECT COUNT(*) AS n FROM letter_previews WHERE letter_id = ?").get(id) as { n: number }).n;
  }

  preview(id: number, page: number): Buffer | undefined {
    return (this.db.prepare("SELECT png FROM letter_previews WHERE letter_id = ? AND page = ?").get(id, page) as { png: Buffer } | undefined)?.png;
  }

  /** People seen in recent letters' "send the signed letter to" lists. */
  pastCopies(limit = 300): { email: string; name: string }[] {
    const rows = this.db.prepare("SELECT content FROM letters ORDER BY id DESC LIMIT ?").all(limit) as { content: string }[];
    const out = new Map<string, string>();
    for (const r of rows) {
      try {
        const l = (JSON.parse(r.content) as { letter?: { copyTo?: { email: string; name?: string }[]; rEmail?: string; rName?: string } }).letter;
        for (const c of l?.copyTo ?? []) if (!out.has(c.email)) out.set(c.email, c.name ?? "");
        if (l?.rEmail && !out.has(l.rEmail)) out.set(l.rEmail, l.rName ?? "");
      } catch {
        /* older rows */
      }
    }
    return [...out].map(([email, name]) => ({ email, name }));
  }

  /** Only drafts can be deleted; sent letters are kept as records. */
  deleteDraft(id: number): boolean {
    return this.db.prepare("DELETE FROM letters WHERE id = ? AND status = 'draft'").run(id).changes > 0;
  }
}
