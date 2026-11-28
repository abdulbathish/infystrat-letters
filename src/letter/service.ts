import type { Directory } from "../directory.js";
import type { Me } from "../auth.js";
import type { LetterRepo, LetterRow, Repo } from "../repo.js";
import type { SignApi } from "../sign/client.js";
import { deptOf, openFields, submission, type StudioLetter } from "../studio/letter.js";
import type { Studio } from "../studio/studio.js";
import { locateFields, type Placement } from "./locate.js";

export class UserError extends Error {}

export interface LetterDeps {
  repo: Repo;
  letters: LetterRepo;
  studio: Studio;
  renderPdf: (html: string) => Promise<Buffer>;
  renderPreview: (html: string) => Promise<Buffer[]>;
  locate?: (pdf: Buffer) => Promise<Placement>;
  sign: SignApi | null;
  appUrl: string;
  signerOtp?: boolean;
  /** Microsoft 365 directory search for the people picker. */
  directory?: Directory | null;
}

/** What a letter row keeps in `content`. */
export interface StoredContent {
  source: "studio";
  deptName: string;
  letter: StudioLetter;
}

export const canSee = (me: Me, l: LetterRow) => me.isAdmin || l.creator_email === me.email;

const today = () => new Date().toISOString().slice(0, 10);

/**
 * Take a letter submitted from the Studio, check it, give it the next reference, put in the role's signer,
 * print it on the server without the watermark and keep it as a draft. Returns the new letter's id.
 */
export async function createFromStudio(d: LetterDeps, me: Me, input: unknown): Promise<number> {
  if (!me.isCreator) throw new UserError("Only creators can make letters.");
  const p = submission.safeParse(input);
  if (!p.success) throw new UserError(p.error.issues[0]?.message ?? "The letter could not be read.");
  const { role: code, letter: l } = p.data;
  const role = d.repo.getRoleByCode(code);
  if (!role || !role.active) throw new UserError("That role is not in use.");
  if (!role.holder_email) throw new UserError(`No one is assigned to ${role.code} yet. An admin can set it under Roles.`);

  const open = openFields(l);
  if (open.length) throw new UserError(`Still in [brackets]: ${open.map((f) => f.label + (f.n > 1 ? ` (${f.n})` : "")).join(", ")}. Fill these in first.`);
  const subject = l.subject.trim();
  if (!subject) throw new UserError("Add a subject.");
  if (!l.body.trim()) throw new UserError("Write the letter.");

  const dept = deptOf(l);
  const date = l.date || today();
  const reference = d.letters.nextReference(dept.code, Number(date.slice(0, 4)));
  // The server owns the reference and the signer. A single hand-signed signatory, signed in Sign.
  const letter: StudioLetter = {
    ...l,
    date,
    ref: reference,
    sName: role.holder_name || role.holder_email,
    sTitle: role.title,
    sContact: "",
  };
  const printed = { ...letter, sigMode: "line", sigImg: "", two: false, s2Name: "", s2Title: "", s2Org: "" };

  const pdf = await d.renderPdf(d.studio.printHtml(printed));
  const previews = await d.renderPreview(d.studio.previewHtml(printed));
  const placement = await (d.locate ?? locateFields)(pdf);
  const content: StoredContent = { source: "studio", deptName: dept.name, letter };
  const id = d.letters.create({
    reference,
    department: dept.code,
    title: subject,
    content,
    role_code: role.code,
    role_title: role.title,
    signer_name: letter.sName,
    signer_email: role.holder_email,
    creator_email: me.email,
    pdf,
    placement,
  });
  d.letters.savePreviews(id, previews);
  d.repo.audit(me.email, "letter drafted", `${reference}: ${subject} → ${role.code}`);
  return id;
}

/** Watermarked page images, made now for a letter from before previews existed. */
export async function ensurePreviews(d: LetterDeps, l: LetterRow): Promise<number> {
  const have = d.letters.previewCount(l.id);
  if (have) return have;
  const letter = contentOf(l).letter;
  if (!letter) return 0;
  const pngs = await d.renderPreview(d.studio.previewHtml({ ...letter, sigMode: "line", sigImg: "", two: false }));
  d.letters.savePreviews(l.id, pngs);
  return pngs.length;
}

const inFlight = new Set<number>();

const contentOf = (l: LetterRow): Partial<StoredContent> => {
  try {
    return JSON.parse(l.content) as Partial<StoredContent>;
  } catch {
    return {};
  }
};

/** Who gets the signed letter from Sign: the addressee (if an email was given) and the creator. */
export function copiesOf(l: LetterRow): { name: string; email: string }[] {
  const letter = contentOf(l).letter;
  const out: { name: string; email: string }[] = [];
  const add = (email: string | undefined, name: string) => {
    const e = (email ?? "").trim().toLowerCase();
    if (e && e !== l.signer_email.toLowerCase() && !out.some((x) => x.email === e)) out.push({ email: e, name: name || e });
  };
  for (const c of letter?.copyTo ?? []) add(c.email, c.name);
  add(letter?.rEmail, letter?.rName ?? "");
  add(l.creator_email, "");
  return out;
}

/** Send a draft through InfyStrat Sign to the signer it was drafted for. */
export async function sendDraft(d: LetterDeps, me: Me, id: number): Promise<void> {
  const l = d.letters.get(id);
  if (!l || !canSee(me, l)) throw new UserError("Letter not found.");
  if (l.status !== "draft") throw new UserError("This letter has already been sent.");
  if (!d.sign) throw new UserError("Sending is not set up yet: the InfyStrat Sign API token is missing on the server.");
  if (inFlight.has(id)) throw new UserError("This letter is already being sent.");
  const pdf = d.letters.pdf(id);
  if (!pdf || !l.placement) throw new UserError("This draft has no PDF. Make it again.");
  const placement = JSON.parse(l.placement) as Placement;
  inFlight.add(id);
  try {
    const envelopeId = await d.sign.send({
      title: `${l.reference} · ${l.title}`,
      externalId: `letters:${l.id}`,
      fileName: `InfyStrat-${l.reference.replaceAll("/", "-")}.pdf`,
      pdf,
      signer: { name: l.signer_name, email: l.signer_email },
      copies: copiesOf(l),
      signerOtp: d.signerOtp ?? true,
      signature: placement.signature,
      date: placement.date,
      subject: `Please sign: ${l.title} (${l.reference})`,
      message: `${contentOf(l).deptName || l.department} has prepared "${l.title}" (${l.reference}) for your signature as ${l.role_title}. It was created by ${me.name || me.email} in InfyStrat Letters.`,
    });
    d.letters.markSent(id, envelopeId);
    d.repo.audit(me.email, "letter sent", `${l.reference} → ${l.role_code} (${l.signer_email})`);
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    d.letters.setError(id, msg);
    d.repo.audit(me.email, "letter send failed", `${l.reference}: ${msg}`);
    throw new UserError(`Sending failed: ${msg}`);
  } finally {
    inFlight.delete(id);
  }
}
