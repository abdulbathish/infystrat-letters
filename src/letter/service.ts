import { z } from "zod";
import type { Me } from "../auth.js";
import type { LetterRepo, LetterRow, Repo } from "../repo.js";
import type { SignApi } from "../sign/client.js";
import { CLASSIFICATIONS, DEPARTMENTS, departmentName } from "./departments.js";
import { locateFields, type Placement } from "./locate.js";
import { type LetterContent, renderLetterHtml } from "./template.js";

const deptCodes = DEPARTMENTS.map((d) => d.code) as [string, ...string[]];

export const letterForm = z.object({
  department: z.enum(deptCodes, { message: "Pick a department" }),
  contactEmail: z.string().trim().toLowerCase().pipe(z.email("Enter a valid contact email").max(120)),
  classification: z.enum(Object.keys(CLASSIFICATIONS) as [keyof typeof CLASSIFICATIONS, ...(keyof typeof CLASSIFICATIONS)[]]),
  date: z.iso.date("Enter a valid date"),
  role: z.string().trim().min(1, "Pick who signs"),
  title: z.string().trim().min(1, "Add a subject").max(90, "Keep the subject under 90 characters"),
  recipientName: z.string().trim().min(1, "Add who the letter is to").max(120),
  recipientLines: z.string().max(400).default(""),
  greeting: z.string().trim().max(120).default(""),
  body: z.string().trim().min(1, "Write the letter").max(12000, "The letter is too long"),
  closing: z.string().trim().max(60).default("Yours sincerely,"),
});

export type LetterForm = z.infer<typeof letterForm>;

export class UserError extends Error {}

export interface LetterDeps {
  repo: Repo;
  letters: LetterRepo;
  renderPdf: (html: string) => Promise<Buffer>;
  locate?: (pdf: Buffer) => Promise<Placement>;
  sign: SignApi | null;
  appUrl: string;
}

export const canSee = (me: Me, l: LetterRow) => me.isAdmin || l.creator_email === me.email;

/** Check the form, print the letter and keep it as a draft. Returns the new letter's id. */
export async function createDraft(d: LetterDeps, me: Me, input: Record<string, unknown>): Promise<number> {
  if (!me.isCreator) throw new UserError("Only creators can make letters.");
  const p = letterForm.safeParse(input);
  if (!p.success) throw new UserError(p.error.issues[0]?.message ?? "Check the form");
  const f = p.data;
  const role = d.repo.getRoleByCode(f.role);
  if (!role || !role.active) throw new UserError("That role is not in use.");
  if (!role.holder_email) throw new UserError(`No one is assigned to ${role.code} yet. An admin can set it under Roles.`);

  const year = Number(f.date.slice(0, 4));
  const reference = d.letters.nextReference(f.department, year);
  const content: LetterContent = {
    reference,
    department: f.department,
    contactEmail: f.contactEmail,
    classification: f.classification,
    date: f.date,
    title: f.title,
    recipientName: f.recipientName,
    recipientLines: f.recipientLines,
    greeting: f.greeting,
    body: f.body,
    closing: f.closing,
    signerName: role.holder_name || role.holder_email,
    signerTitle: role.title,
  };
  const pdf = await d.renderPdf(renderLetterHtml(content));
  const placement = await (d.locate ?? locateFields)(pdf);
  const id = d.letters.create({
    reference,
    department: f.department,
    title: f.title,
    content: { ...f, role: role.code },
    role_code: role.code,
    role_title: role.title,
    signer_name: content.signerName,
    signer_email: role.holder_email,
    creator_email: me.email,
    pdf,
    placement,
  });
  d.repo.audit(me.email, "letter drafted", `${reference}: ${f.title} → ${role.code}`);
  return id;
}

const inFlight = new Set<number>();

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
      signature: placement.signature,
      date: placement.date,
      subject: `Please sign: ${l.title} (${l.reference})`,
      message: `${departmentName(l.department)} has prepared "${l.title}" (${l.reference}) for your signature as ${l.role_title}. It was created by ${me.name || me.email} in InfyStrat Letters.`,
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
