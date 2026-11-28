import { Hono } from "hono";
import { z } from "zod";
import type { Env } from "../auth.js";
import { emailDomain, requireAdmin } from "../auth.js";
import type { Config } from "../config.js";
import type { Repo } from "../repo.js";
import { ActivityPage, PeoplePage, RolesPage } from "../views/pages.js";

const text = (max: number) => z.string().trim().max(max);
const optEmail = z.union([z.literal(""), z.email().max(120)]);
const checkbox = z.preprocess((v) => v === "on" || v === "true" || v === "1", z.boolean());

const roleEdit = z.object({
  title: text(80).min(1, "Title is required"),
  holder_name: text(80).default(""),
  holder_email: z.string().trim().toLowerCase().pipe(optEmail).default(""),
  active: checkbox.default(false),
});

const roleNew = roleEdit.omit({ active: true }).extend({
  code: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z][A-Z0-9]{1,11}$/, "Code must be 2 to 12 letters or digits, starting with a letter"),
});

const person = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email("Enter a valid email").max(120)),
  name: text(80).default(""),
  is_creator: checkbox.default(false),
  is_admin: checkbox.default(false),
  active: checkbox.default(false),
});

const firstIssue = (e: z.ZodError) => e.issues[0]?.message ?? "Invalid input";

export function adminRoutes(cfg: Config, repo: Repo): Hono<Env> {
  const r = new Hono<Env>();
  r.use("*", requireAdmin);

  const ok = (q: string | undefined) => (q === "saved" ? "Saved." : q === "added" ? "Added." : undefined);

  // ---- roles
  r.get("/roles", (c) => c.html(RolesPage({ me: c.get("me")!, roles: repo.listRoles(), ok: ok(c.req.query("m")) })));

  r.post("/roles", async (c) => {
    const me = c.get("me")!;
    const p = roleNew.safeParse(await c.req.parseBody());
    const fail = (err: string) => c.html(RolesPage({ me, roles: repo.listRoles(), err }), 400);
    if (!p.success) return fail(firstIssue(p.error));
    if (repo.getRoleByCode(p.data.code)) return fail(`A role with code ${p.data.code} already exists.`);
    repo.createRole(p.data);
    repo.audit(me.email, "role added", `${p.data.code}: ${p.data.title} → ${p.data.holder_email || "no one"}`);
    return c.redirect("/admin/roles?m=added", 303);
  });

  r.post("/roles/:id{[0-9]+}", async (c) => {
    const me = c.get("me")!;
    const role = repo.getRole(Number(c.req.param("id")));
    if (!role) return c.notFound();
    const p = roleEdit.safeParse(await c.req.parseBody());
    if (!p.success) return c.html(RolesPage({ me, roles: repo.listRoles(), err: `${role.code}: ${firstIssue(p.error)}` }), 400);
    repo.updateRole(role.id, p.data);
    const changes: string[] = [];
    if (role.title !== p.data.title) changes.push(`title "${role.title}" → "${p.data.title}"`);
    if (role.holder_email !== p.data.holder_email) changes.push(`signer ${role.holder_email || "no one"} → ${p.data.holder_email || "no one"}`);
    if (role.holder_name !== p.data.holder_name) changes.push(`name "${role.holder_name}" → "${p.data.holder_name}"`);
    if ((role.active === 1) !== p.data.active) changes.push(p.data.active ? "turned on" : "turned off");
    if (changes.length) repo.audit(me.email, "role changed", `${role.code}: ${changes.join("; ")}`);
    return c.redirect("/admin/roles?m=saved", 303);
  });

  // ---- people
  const peoplePage = (c: { get: (k: "me") => Env["Variables"]["me"] }, m: { ok?: string | undefined; err?: string | undefined }) =>
    PeoplePage({ me: c.get("me")!, users: repo.listUsers(), domains: cfg.ALLOWED_DOMAINS, bootstrap: cfg.BOOTSTRAP_ADMINS, ...m });

  r.get("/people", (c) => c.html(peoplePage(c, { ok: ok(c.req.query("m")) })));

  r.post("/people", async (c) => {
    const me = c.get("me")!;
    const p = person.safeParse(await c.req.parseBody());
    if (!p.success) return c.html(peoplePage(c, { err: firstIssue(p.error) }), 400);
    const u = p.data;
    if (!cfg.ALLOWED_DOMAINS.includes(emailDomain(u.email)))
      return c.html(peoplePage(c, { err: `Only ${cfg.ALLOWED_DOMAINS.join(", ")} addresses can be added.` }), 400);

    const before = repo.getUser(u.email);
    const losesAdmin = before?.is_admin === 1 && before.active === 1 && !(u.is_admin && u.active);
    if (losesAdmin && cfg.BOOTSTRAP_ADMINS.length === 0 && repo.countActiveAdmins() <= 1)
      return c.html(peoplePage(c, { err: "You can't remove the last admin. Make someone else an admin first." }), 400);

    repo.upsertUser(u);
    const flags = [u.is_creator && "creator", u.is_admin && "admin", !u.active && "inactive"].filter(Boolean).join(", ") || "no access";
    repo.audit(me.email, before ? "person changed" : "person added", `${u.email}: ${flags}`);
    return c.redirect(`/admin/people?m=${before ? "saved" : "added"}`, 303);
  });

  // ---- activity
  r.get("/activity", (c) => c.html(ActivityPage({ me: c.get("me")!, entries: repo.recentAudit(100) })));

  return r;
}
