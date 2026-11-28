import { Hono } from "hono";
import type { Env } from "../auth.js";
import { requireUser } from "../auth.js";
import { canSee, copiesOf, createFromStudio, ensurePreviews, type LetterDeps, sendDraft, UserError } from "../letter/service.js";
import { fetchSignedPdf } from "../sign/webhook.js";
import { HomePage, LetterPage } from "../views/pages.js";

export function letterRoutes(d: LetterDeps): Hono<Env> {
  const r = new Hono<Env>();
  r.use("*", requireUser);

  const load = (me: NonNullable<Env["Variables"]["me"]>, raw: string) => {
    const l = d.letters.get(Number(raw));
    return l && canSee(me, l) ? l : undefined;
  };

  r.get("/", (c) => {
    const me = c.get("me")!;
    const letters = d.letters.list(me.isAdmin ? {} : { creator: me.email });
    return c.html(HomePage({ me, letters, ok: c.req.query("m") === "deleted" ? "Draft deleted." : undefined }));
  });

  r.get("/letters/new", (c) => c.redirect("/studio", 302));

  // The Letter Studio, as the letter editor.
  r.get("/studio", (c) => {
    const me = c.get("me")!;
    if (!me.isCreator) return c.text("Only creators can make letters.", 403);
    const roles = d.repo
      .listRoles()
      .filter((x) => x.active)
      .map((x) => ({ code: x.code, title: x.title, holderName: x.holder_email ? x.holder_name || x.holder_email : "" }));
    c.header("cache-control", "no-store");
    return c.html(d.studio.editorHtml({ nonce: c.get("secureHeadersNonce") ?? "", roles, userName: me.name || me.email }));
  });

  // Suggestions for "Send the signed letter to": the Microsoft 365 directory, role holders, Letters users and past recipients.
  r.get("/studio/people", async (c) => {
    const me = c.get("me")!;
    if (!me.isCreator) return c.json([], 403);
    const q = (c.req.query("q") ?? "").trim().toLowerCase();
    if (q.length < 2) return c.json([]);
    const fromDirectory = d.directory ? d.directory.search(q) : Promise.resolve([]);
    const people = new Map<string, { email: string; name: string; note: string }>();
    const add = (email: string | null, name: string, note: string) => {
      if (!email) return;
      const e = email.toLowerCase();
      const had = people.get(e);
      if (!had) people.set(e, { email: e, name, note });
      else if (!had.name && name) had.name = name;
    };
    for (const x of d.repo.listRoles()) if (x.active) add(x.holder_email, x.holder_name, x.title);
    for (const u of d.repo.listUsers()) if (u.active) add(u.email, u.name, "InfyStrat Letters");
    for (const p of d.letters.pastCopies()) add(p.email, p.name, "Sent to before");
    const known = [...people.values()].filter((p) => p.email.includes(q) || p.name.toLowerCase().includes(q));
    for (const p of await fromDirectory) {
      const had = people.get(p.email);
      if (!had) {
        people.set(p.email, p);
        known.push(p);
      } else if (!had.name && p.name) had.name = p.name;
    }
    const hits = known
      .sort((a, b) => Number(b.name.toLowerCase().startsWith(q) || b.email.startsWith(q)) - Number(a.name.toLowerCase().startsWith(q) || a.email.startsWith(q)))
      .slice(0, 8);
    return c.json(hits);
  });

  r.post("/studio/submit", async (c) => {
    const me = c.get("me")!;
    // JSON only: a cross-site page cannot send this without a CORS preflight, which we never allow.
    if (!(c.req.header("content-type") ?? "").startsWith("application/json")) return c.json({ error: "Send the letter as JSON." }, 415);
    const body = await c.req.json().catch(() => null);
    try {
      const id = await createFromStudio(d, me, body);
      return c.json({ id });
    } catch (e) {
      if (e instanceof UserError) return c.json({ error: e.message }, 400);
      throw e;
    }
  });

  r.get("/letters/:id{[0-9]+}", async (c) => {
    const me = c.get("me")!;
    const l = load(me, c.req.param("id"));
    if (!l) return c.notFound();
    const pages = await ensurePreviews(d, l).catch(() => 0);
    const ok = c.req.query("m") === "sent" ? "Sent. The signer has been emailed a link to sign." : undefined;
    return c.html(LetterPage({ me, letter: l, pages, canSend: Boolean(d.sign), copies: copiesOf(l), signerOtp: d.signerOtp ?? true, ok }));
  });

  // The letter page shows watermarked page images. The clean unsigned PDF is never served: it only goes to Sign.
  r.get("/letters/:id{[0-9]+}/page/:n{[0-9]+}", (c) => {
    const me = c.get("me")!;
    const l = load(me, c.req.param("id"));
    const png = l && d.letters.preview(l.id, Number(c.req.param("n")));
    if (!png) return c.notFound();
    return c.body(new Uint8Array(png), 200, { "content-type": "image/png", "cache-control": "private, max-age=3600" });
  });

  r.get("/letters/:id{[0-9]+}/signed", async (c) => {
    const me = c.get("me")!;
    const l = load(me, c.req.param("id"));
    if (!l || l.status !== "completed" || !l.envelope_id) return c.notFound();
    // Normally kept when Sign reports completion; fetched here if that did not work at the time.
    const pdf = d.letters.signedPdf(l.id) ?? (await fetchSignedPdf(d, l.id, l.envelope_id));
    if (!pdf) return c.text("The signed PDF is not available from InfyStrat Sign yet. Try again in a minute.", 503);
    return c.body(new Uint8Array(pdf), 200, {
      "content-type": "application/pdf",
      "content-disposition": `inline; filename="InfyStrat-${l.reference.replaceAll("/", "-")}-signed.pdf"`,
      "cache-control": "private, no-store",
    });
  });

  r.post("/letters/:id{[0-9]+}/send", async (c) => {
    const me = c.get("me")!;
    const l = load(me, c.req.param("id"));
    if (!l) return c.notFound();
    try {
      await sendDraft(d, me, l.id);
      return c.redirect(`/letters/${l.id}?m=sent`, 303);
    } catch (e) {
      if (!(e instanceof UserError)) throw e;
      return c.html(LetterPage({ me, letter: d.letters.get(l.id)!, pages: d.letters.previewCount(l.id), canSend: Boolean(d.sign), copies: copiesOf(l), signerOtp: d.signerOtp ?? true, err: e.message }), 400);
    }
  });

  r.post("/letters/:id{[0-9]+}/delete", (c) => {
    const me = c.get("me")!;
    const l = load(me, c.req.param("id"));
    if (!l) return c.notFound();
    if (d.letters.deleteDraft(l.id)) d.repo.audit(me.email, "draft deleted", `${l.reference}: ${l.title}`);
    return c.redirect("/?m=deleted", 303);
  });

  return r;
}
