import { Hono } from "hono";
import type { Env } from "../auth.js";
import { requireUser } from "../auth.js";
import { CLASSIFICATIONS, DEPARTMENTS } from "../letter/departments.js";
import { canSee, createDraft, type LetterDeps, sendDraft, UserError } from "../letter/service.js";
import { HomePage, LetterPage, NewLetterPage } from "../views/pages.js";

export function letterRoutes(d: LetterDeps): Hono<Env> {
  const r = new Hono<Env>();
  r.use("*", requireUser);

  const newPage = (me: Env["Variables"]["me"], values: Record<string, string | undefined>, err?: string) =>
    NewLetterPage({ me: me!, roles: d.repo.listRoles(), departments: DEPARTMENTS, classifications: Object.keys(CLASSIFICATIONS), values, err });

  const load = (me: NonNullable<Env["Variables"]["me"]>, raw: string) => {
    const l = d.letters.get(Number(raw));
    return l && canSee(me, l) ? l : undefined;
  };

  r.get("/", (c) => {
    const me = c.get("me")!;
    const letters = d.letters.list(me.isAdmin ? {} : { creator: me.email });
    return c.html(HomePage({ me, letters, ok: c.req.query("m") === "deleted" ? "Draft deleted." : undefined }));
  });

  r.get("/letters/new", (c) => {
    const me = c.get("me")!;
    if (!me.isCreator) return c.text("Only creators can make letters.", 403);
    return c.html(newPage(me, { role: c.req.query("role") }));
  });

  r.post("/letters", async (c) => {
    const me = c.get("me")!;
    const form = (await c.req.parseBody()) as Record<string, string>;
    try {
      const id = await createDraft(d, me, form);
      return c.redirect(`/letters/${id}`, 303);
    } catch (e) {
      if (e instanceof UserError) return c.html(newPage(me, form, e.message), 400);
      throw e;
    }
  });

  r.get("/letters/:id{[0-9]+}", (c) => {
    const me = c.get("me")!;
    const l = load(me, c.req.param("id"));
    if (!l) return c.notFound();
    const ok = c.req.query("m") === "sent" ? "Sent. The signer has been emailed a link to sign." : undefined;
    return c.html(LetterPage({ me, letter: l, canSend: Boolean(d.sign), ok }));
  });

  r.get("/letters/:id{[0-9]+}/pdf", (c) => {
    const me = c.get("me")!;
    const l = load(me, c.req.param("id"));
    const pdf = l && d.letters.pdf(l.id);
    if (!l || !pdf) return c.notFound();
    return c.body(new Uint8Array(pdf), 200, {
      "content-type": "application/pdf",
      "content-disposition": `inline; filename="InfyStrat-${l.reference.replaceAll("/", "-")}.pdf"`,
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
      return c.html(LetterPage({ me, letter: d.letters.get(l.id)!, canSend: Boolean(d.sign), err: e.message }), 400);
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
