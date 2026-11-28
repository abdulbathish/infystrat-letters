import type { Child } from "hono/jsx";
import type { Me } from "../auth.js";
import type { AuditEntry, Role, User } from "../repo.js";
import { css } from "./styles.js";

const Shell = (p: { title: string; children: Child }) =>
  "<!doctype html>" +
  (
    <html lang="en">
      <head>
        <meta charset="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <meta name="robots" content="noindex" />
        <title>{p.title} · InfyStrat Letters</title>
        <style>{css}</style>
      </head>
      <body>{p.children}</body>
    </html>
  ).toString();

type Tab = "home" | "roles" | "people" | "activity";

const Layout = (p: { me: Me; tab: Tab; title: string; children: Child }) =>
  Shell({
    title: p.title,
    children: (
      <>
        <div class="strip" />
        <header class="top">
          <div class="in">
            <a class="brand" href="/">InfyStrat Letters</a>
            <nav>
              <a href="/" class={p.tab === "home" ? "on" : ""}>Letters</a>
              {p.me.isAdmin && (
                <>
                  <a href="/admin/roles" class={p.tab === "roles" ? "on" : ""}>Roles</a>
                  <a href="/admin/people" class={p.tab === "people" ? "on" : ""}>People</a>
                  <a href="/admin/activity" class={p.tab === "activity" ? "on" : ""}>Activity</a>
                </>
              )}
            </nav>
            <div class="who">
              <span>{p.me.name || p.me.email}</span>
              <form class="inline" method="post" action="/auth/logout">
                <button class="ghost" type="submit">Sign out</button>
              </form>
            </div>
          </div>
        </header>
        <main>{p.children}</main>
      </>
    ),
  });

const Msg = (p: { ok?: string | undefined; err?: string | undefined }) => (
  <>
    {p.ok && <div class="msg ok" role="status">{p.ok}</div>}
    {p.err && <div class="msg err" role="alert">{p.err}</div>}
  </>
);

export const SignInPage = (p: { error?: string | undefined; microsoft: boolean; devLogin: boolean }) =>
  Shell({
    title: "Sign in",
    children: (
      <div class="signin">
        <div class="box">
          <div class="strip" />
          <div class="pad">
            <h1>InfyStrat Letters</h1>
            <p class="muted">Company letters signed by the right role, through InfyStrat Sign.</p>
            <Msg err={p.error} />
            {p.microsoft ? (
              <a class="btn" href="/auth/login">Sign in with Microsoft</a>
            ) : (
              <p class="muted">Microsoft sign-in is not set up on this server yet.</p>
            )}
            {p.devLogin && (
              <form method="post" action="/auth/dev-login" style="margin-top:20px">
                <label class="field">
                  <span>Local testing: sign in as</span>
                  <input type="email" name="email" required placeholder="name@infystrat.com" />
                </label>
                <p><button type="submit">Dev sign-in</button></p>
              </form>
            )}
          </div>
        </div>
      </div>
    ),
  });

export const HomePage = (p: { me: Me; roles: Role[] }) =>
  Layout({
    me: p.me,
    tab: "home",
    title: "Letters",
    children: (
      <>
        <h1>Letters</h1>
        <p class="lead">Creating and sending letters arrives in the next update.</p>
        {p.me.isCreator ? (
          <div class="card">
            <h2>Roles you will be able to send to</h2>
            <ul>
              {p.roles
                .filter((r) => r.active)
                .map((r) => (
                  <li>
                    {r.title} ({r.code}){r.holder_email ? ` · ${r.holder_name || r.holder_email}` : ""}
                    {!r.holder_email && <span class="tag warn"> no one assigned</span>}
                  </li>
                ))}
            </ul>
          </div>
        ) : (
          <div class="card">You are an admin but not a creator, so you can manage roles and people but not send letters.</div>
        )}
      </>
    ),
  });

export const RolesPage = (p: { me: Me; roles: Role[]; ok?: string | undefined; err?: string | undefined }) =>
  Layout({
    me: p.me,
    tab: "roles",
    title: "Roles",
    children: (
      <>
        <h1>Roles</h1>
        <p class="lead">Each role signs as one person. A letter sent to a role goes to the person shown here at the time it is sent.</p>
        <Msg ok={p.ok} err={p.err} />
        <div class="card scroll">
          <table>
            <thead>
              <tr>
                <th>Code</th>
                <th>Title as printed</th>
                <th>Signer name</th>
                <th>Signer email</th>
                <th>In use</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {p.roles.map((r) => (
                <tr class={r.active ? "" : "off"}>
                  <td>
                    <strong>{r.code}</strong>
                  </td>
                  <td>
                    <input form={`role-${r.id}`} type="text" name="title" value={r.title} required maxlength={80} aria-label={`${r.code} title`} />
                  </td>
                  <td>
                    <input form={`role-${r.id}`} type="text" name="holder_name" value={r.holder_name} maxlength={80} aria-label={`${r.code} signer name`} />
                  </td>
                  <td>
                    <input form={`role-${r.id}`} type="email" name="holder_email" value={r.holder_email} maxlength={120} aria-label={`${r.code} signer email`} />
                  </td>
                  <td>
                    <input form={`role-${r.id}`} type="checkbox" name="active" checked={r.active === 1} aria-label={`${r.code} in use`} />
                  </td>
                  <td>
                    <form id={`role-${r.id}`} method="post" action={`/admin/roles/${r.id}`}>
                      <button type="submit">Save</button>
                    </form>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div class="card">
          <h2>Add a role</h2>
          <form method="post" action="/admin/roles" class="grid">
            <label class="field"><span>Code</span><input type="text" name="code" required maxlength={12} pattern="[A-Za-z][A-Za-z0-9]{1,11}" placeholder="COO" /></label>
            <label class="field"><span>Title as printed</span><input type="text" name="title" required maxlength={80} placeholder="Chief Operating Officer" /></label>
            <label class="field"><span>Signer name</span><input type="text" name="holder_name" maxlength={80} /></label>
            <label class="field"><span>Signer email</span><input type="email" name="holder_email" maxlength={120} /></label>
            <div><button type="submit">Add role</button></div>
          </form>
        </div>
      </>
    ),
  });

export const PeoplePage = (p: { me: Me; users: User[]; domains: string[]; bootstrap: string[]; ok?: string | undefined; err?: string | undefined }) =>
  Layout({
    me: p.me,
    tab: "people",
    title: "People",
    children: (
      <>
        <h1>People</h1>
        <p class="lead">
          Only people listed here can sign in. Creators make and send letters; admins manage roles and people. Allowed email domains: {p.domains.join(", ")}.
        </p>
        <Msg ok={p.ok} err={p.err} />
        <div class="card scroll">
          <table>
            <thead>
              <tr>
                <th>Email</th>
                <th>Name</th>
                <th>Creator</th>
                <th>Admin</th>
                <th>Active</th>
                <th>Last sign-in</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {p.users.map((u) => {
                const f = `user-${u.email}`;
                return (
                  <tr class={u.active ? "" : "off"}>
                    <td>
                      {u.email}
                      {p.bootstrap.includes(u.email) && <span class="tag"> always admin</span>}
                    </td>
                    <td><input form={f} type="text" name="name" value={u.name} maxlength={80} aria-label={`${u.email} name`} /></td>
                    <td><input form={f} type="checkbox" name="is_creator" checked={u.is_creator === 1} aria-label={`${u.email} creator`} /></td>
                    <td><input form={f} type="checkbox" name="is_admin" checked={u.is_admin === 1} aria-label={`${u.email} admin`} /></td>
                    <td><input form={f} type="checkbox" name="active" checked={u.active === 1} aria-label={`${u.email} active`} /></td>
                    <td class="muted">{u.last_login ? u.last_login.slice(0, 16).replace("T", " ") + " UTC" : "never"}</td>
                    <td>
                      <form id={f} method="post" action="/admin/people">
                        <input type="hidden" name="email" value={u.email} />
                        <button type="submit">Save</button>
                      </form>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <div class="card">
          <h2>Add a person</h2>
          <form method="post" action="/admin/people" class="grid">
            <label class="field"><span>Email</span><input type="email" name="email" required maxlength={120} placeholder="name@infystrat.com" /></label>
            <label class="field"><span>Name</span><input type="text" name="name" maxlength={80} /></label>
            <label class="chk"><input type="checkbox" name="is_creator" checked /> Creator</label>
            <label class="chk"><input type="checkbox" name="is_admin" /> Admin</label>
            <input type="hidden" name="active" value="on" />
            <div><button type="submit">Add person</button></div>
          </form>
        </div>
      </>
    ),
  });

export const ActivityPage = (p: { me: Me; entries: AuditEntry[] }) =>
  Layout({
    me: p.me,
    tab: "activity",
    title: "Activity",
    children: (
      <>
        <h1>Activity</h1>
        <p class="lead">The latest 100 sign-ins and changes.</p>
        <div class="card scroll">
          <table>
            <thead>
              <tr><th>When (UTC)</th><th>Who</th><th>What</th><th>Detail</th></tr>
            </thead>
            <tbody>
              {p.entries.map((e) => (
                <tr>
                  <td class="muted">{e.at.slice(0, 19).replace("T", " ")}</td>
                  <td>{e.actor}</td>
                  <td>{e.action}</td>
                  <td>{e.detail}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </>
    ),
  });
