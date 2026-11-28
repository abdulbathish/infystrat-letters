import { createHash, timingSafeEqual } from "node:crypto";
import { Hono } from "hono";
import { z } from "zod";
import type { LetterRepo, Repo } from "../repo.js";
import type { SignApi } from "./client.js";

/** The parts of a Documenso v2.18 webhook call we use. */
const call = z.object({
  event: z.string(),
  createdAt: z.string().optional(),
  payload: z.object({
    envelopeId: z.string(),
    externalId: z.string().nullable().optional(),
    completedAt: z.string().nullable().optional(),
    recipients: z
      .array(z.object({ email: z.string(), rejectionReason: z.string().nullable().optional(), readStatus: z.string().optional() }))
      .default([]),
  }),
});

const sameSecret = (a: string, b: string) => {
  const h = (s: string) => createHash("sha256").update(s).digest();
  return timingSafeEqual(h(a), h(b));
};

export interface WebhookDeps {
  repo: Repo;
  letters: LetterRepo;
  sign: SignApi | null;
  secret: string;
}

/** Fetch and keep the signed PDF. Safe to call again; errors are noted on the letter. */
export async function fetchSignedPdf(d: Pick<WebhookDeps, "letters" | "sign">, id: number, envelopeId: string): Promise<Buffer | undefined> {
  if (!d.sign) return undefined;
  try {
    const pdf = await d.sign.downloadSigned(envelopeId);
    d.letters.saveSignedPdf(id, pdf);
    return pdf;
  } catch (e) {
    d.letters.setError(id, `Signed, but the signed PDF could not be fetched yet: ${e instanceof Error ? e.message : String(e)}`);
    return undefined;
  }
}

/**
 * POST /webhooks/sign: InfyStrat Sign tells us when a letter is opened, completed, rejected or cancelled.
 * Sign waits at most 10 seconds for an answer, so the signed PDF is fetched after we reply.
 */
export function webhookRoutes(d: WebhookDeps): Hono {
  const r = new Hono();
  r.post("/webhooks/sign", async (c) => {
    if (!d.secret) return c.json({ error: "Webhook secret is not set on this server." }, 503);
    if (!sameSecret(c.req.header("x-documenso-secret") ?? "", d.secret)) return c.json({ error: "Wrong secret." }, 401);
    const parsed = call.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return c.json({ error: "Not a webhook call we understand." }, 400);
    const { event, payload } = parsed.data;
    const l = d.letters.forWebhook(payload.externalId ?? null, payload.envelopeId);
    if (!l) return c.json({ ok: true, ignored: "not a letter from InfyStrat Letters" });
    const at = payload.completedAt || parsed.data.createdAt || new Date().toISOString();
    const by = "InfyStrat Sign";

    switch (event) {
      case "DOCUMENT_OPENED":
        d.letters.markOpened(l.id, at);
        break;
      case "DOCUMENT_COMPLETED":
        if (d.letters.finish(l.id, "completed", at)) d.repo.audit(by, "letter signed", `${l.reference} by ${l.signer_email}`);
        if (!d.letters.signedPdf(l.id)) void fetchSignedPdf(d, l.id, payload.envelopeId);
        break;
      case "DOCUMENT_REJECTED": {
        const reason = payload.recipients.find((x) => x.rejectionReason)?.rejectionReason ?? "";
        if (d.letters.finish(l.id, "declined", at, reason ? `Declined: ${reason}` : "Declined by the signer."))
          d.repo.audit(by, "letter declined", `${l.reference} by ${l.signer_email}${reason ? `: ${reason}` : ""}`);
        break;
      }
      case "DOCUMENT_CANCELLED":
        if (d.letters.finish(l.id, "cancelled", at, "Cancelled in InfyStrat Sign.")) d.repo.audit(by, "letter cancelled", l.reference);
        break;
      default:
        return c.json({ ok: true, ignored: event });
    }
    return c.json({ ok: true });
  });
  return r;
}
