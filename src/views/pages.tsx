import { raw } from "hono/html";
import type { Child } from "hono/jsx";
import type { Me } from "../auth.js";
import type { AuditEntry, LetterRow, Role, User } from "../repo.js";
import { css } from "./styles.js";

const Shell = (p: { title: string; children: Child; bodyClass?: string }) =>
  "<!doctype html>" +
  (
    <html lang="en">
      <head>
        <meta charset="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <meta name="robots" content="noindex" />
        <title>{p.title} · InfyStrat Letters</title>
        <meta name="theme-color" content="#002369" />
        <link rel="icon" href="/brand/favicon.ico" sizes="any" />
        <link rel="icon" href="/brand/icon.svg" type="image/svg+xml" />
        <link rel="apple-touch-icon" href="/brand/apple-touch-icon.png" />
        <link rel="preload" href="/brand/plex.woff2" as="font" type="font/woff2" crossorigin="" />
        <style>{raw(css)}</style>
      </head>
      <body class={p.bodyClass ?? ""}>{p.children}</body>
    </html>
  ).toString();

type Tab = "home" | "roles" | "people" | "activity";

const Layout = (p: { me: Me; tab: Tab; title: string; children: Child }) =>
  Shell({
    title: p.title,
    children: (
      <>
        <header class="top">
          <div class="in">
            <a class="brand" href="/" aria-label="InfyStrat Letters home">
              <img src="/brand/logo-white.svg" alt="InfyStrat" />
              <span>Letters</span>
            </a>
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
                <button type="submit">Sign out</button>
              </form>
            </div>
          </div>
        </header>
        <div class="strip" />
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
    bodyClass: "auth",
    children: (
      <div class="auth-wrap">
        <div class="panel">
          <img src="/brand/logo-white.svg" alt="InfyStrat" />
          <p>Write, sign and send company letters.</p>
        </div>
        <div class="auth-main">
          <div class="auth-card">
            <span class="rule" />
            <h1>Sign in to Letters</h1>
            <p class="lead">Use your InfyStrat Microsoft 365 account.</p>
            <hr />
            <Msg err={p.error} />
            {p.microsoft ? (
              <a class="btn" href="/auth/login">Sign in with Microsoft</a>
            ) : (
              <p class="muted">Microsoft sign-in is not set up on this server yet.</p>
            )}
            {p.devLogin && (
              <form method="post" action="/auth/dev-login" class="form" style="margin-top:22px">
                <label class="field">
                  <span>Local testing: sign in as</span>
                  <input type="email" name="email" required placeholder="name@infystrat.com" />
                </label>
                <button type="submit">Dev sign-in</button>
              </form>
            )}
          </div>
        </div>
      </div>
    ),
  });

const STATUS: Record<string, { label: string; cls: string }> = {
  draft: { label: "Draft", cls: "" },
  pending: { label: "Waiting for signature", cls: "warn" },
  completed: { label: "Signed", cls: "good" },
  declined: { label: "Declined", cls: "bad" },
  cancelled: { label: "Cancelled", cls: "" },
};

export const StatusTag = (p: { status: string }) => {
  const s = STATUS[p.status] ?? { label: p.status, cls: "" };
  return <span class={`tag ${s.cls}`}>{s.label}</span>;
};

const when = (iso: string | null) => (iso ? iso.slice(0, 16).replace("T", " ") + " UTC" : "");

export const HomePage = (p: { me: Me; letters: LetterRow[]; ok?: string | undefined }) =>
  Layout({
    me: p.me,
    tab: "home",
    title: "Letters",
    children: (
      <>
        <div class="head">
          <div>
            <h1>Letters</h1>
            <p class="lead">{p.me.isAdmin ? "Every letter made in InfyStrat Letters." : "Letters you have made."}</p>
          </div>
          {p.me.isCreator && <a class="btn" href="/letters/new">New letter</a>}
        </div>
        <Msg ok={p.ok} />
        {!p.me.isCreator && <div class="card">You are an admin but not a creator, so you can see letters and manage roles and people, but not make letters. Tick Creator for yourself under People to make them.</div>}
        <div class="card scroll">
          {p.letters.length === 0 ? (
            <p class="muted">No letters yet.</p>
          ) : (
            <table>
              <thead>
                <tr><th>Reference</th><th>Subject</th><th>Signer</th><th>Status</th><th>Created</th>{p.me.isAdmin && <th>By</th>}</tr>
              </thead>
              <tbody>
                {p.letters.map((l) => (
                  <tr>
                    <td><a href={`/letters/${l.id}`}>{l.reference}</a></td>
                    <td>{l.title}</td>
                    <td>{l.role_code} · {l.signer_name}</td>
                    <td><StatusTag status={l.status} /></td>
                    <td class="muted">{when(l.created_at)}</td>
                    {p.me.isAdmin && <td class="muted">{l.creator_email}</td>}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </>
    ),
  });

export interface NewLetterValues {
  [k: string]: string | undefined;
}

export const NewLetterPage = (p: {
  me: Me;
  roles: Role[];
  departments: readonly { code: string; name: string }[];
  classifications: string[];
  values: NewLetterValues;
  err?: string | undefined;
}) => {
  const v = p.values;
  const ready = p.roles.filter((r) => r.active && r.holder_email);
  const missing = p.roles.filter((r) => r.active && !r.holder_email);
  return Layout({
    me: p.me,
    tab: "home",
    title: "New letter",
    children: (
      <>
        <h1>New letter</h1>
        <p class="lead">Fill this in and press Preview. Nothing is sent until you check the PDF and press Send.</p>
        <Msg err={p.err} />
        <form method="post" action="/letters" class="card form">
          <div class="grid">
            <label class="field"><span>Who signs</span>
              <select name="role" required>
                <option value="">Pick a role</option>
                {ready.map((r) => <option value={r.code} selected={v.role === r.code}>{r.title} ({r.code}) · {r.holder_name || r.holder_email}</option>)}
              </select>
            </label>
            <label class="field"><span>From department</span>
              <select name="department" required>
                {p.departments.map((d) => <option value={d.code} selected={(v.department ?? "HR") === d.code}>{d.name}</option>)}
              </select>
            </label>
            <label class="field"><span>Contact email on the letter</span><input type="email" name="contactEmail" required value={v.contactEmail ?? "business@infystrat.com"} /></label>
            <label class="field"><span>Classification</span>
              <select name="classification">
                {p.classifications.map((c) => <option value={c} selected={(v.classification ?? "Confidential") === c}>{c}</option>)}
              </select>
            </label>
            <label class="field"><span>Date</span><input type="date" name="date" required value={v.date ?? new Date().toISOString().slice(0, 10)} /></label>
          </div>
          {missing.length > 0 && <p class="muted">Not listed because no one is assigned yet: {missing.map((r) => r.code).join(", ")}.</p>}
          <label class="field"><span>Subject</span><input type="text" name="title" required maxlength={90} value={v.title ?? ""} placeholder="Experience letter" /></label>
          <div class="grid two">
            <label class="field"><span>To (name)</span><input type="text" name="recipientName" required maxlength={120} value={v.recipientName ?? ""} placeholder="Jane Doe" /></label>
            <label class="field"><span>Address (optional, one line each)</span><textarea name="recipientLines" rows={3} maxlength={400}>{v.recipientLines ?? ""}</textarea></label>
          </div>
          <label class="field"><span>Greeting</span><input type="text" name="greeting" maxlength={120} value={v.greeting ?? "Dear Jane,"} /></label>
          <label class="field"><span>Letter (leave a blank line between paragraphs)</span><textarea name="body" rows={14} required maxlength={12000}>{v.body ?? ""}</textarea></label>
          <label class="field"><span>Closing</span><input type="text" name="closing" maxlength={60} value={v.closing ?? "Yours sincerely,"} /></label>
          <p><button type="submit">Preview</button></p>
        </form>
      </>
    ),
  });
};

export const LetterPage = (p: { me: Me; letter: LetterRow; canSend: boolean; ok?: string | undefined; err?: string | undefined }) => {
  const l = p.letter;
  return Layout({
    me: p.me,
    tab: "home",
    title: l.reference,
    children: (
      <>
        <p class="muted"><a href="/">Letters</a> / {l.reference}</p>
        <div class="head">
          <div>
            <h1>{l.title}</h1>
            <p class="lead">{l.reference} · to be signed by {l.signer_name} ({l.role_title}) · <StatusTag status={l.status} /></p>
          </div>
        </div>
        <Msg ok={p.ok} err={p.err || l.last_error || undefined} />
        {l.status === "draft" && (
          <div class="card actions">
            <p>Check the PDF below. The signature and date boxes are placed where the lines are. Sending emails <b>{l.signer_email}</b> through InfyStrat Sign.</p>
            <div class="row-btns">
              <form method="post" action={`/letters/${l.id}/send`}>
                <button type="submit" disabled={!p.canSend}>Send for signature</button>
              </form>
              <form method="post" action={`/letters/${l.id}/delete`}>
                <button class="ghost" type="submit">Delete draft</button>
              </form>
            </div>
            {!p.canSend && <p class="muted">Sending is switched off until the InfyStrat Sign API token is set on the server.</p>}
          </div>
        )}
        {l.status === "pending" && <div class="card">Sent {when(l.sent_at)}. {l.signer_name} has been emailed a link to sign.</div>}
        <dl class="facts card">
          <div><dt>Created by</dt><dd>{l.creator_email}, {when(l.created_at)}</dd></div>
          <div><dt>Signer</dt><dd>{l.signer_name} · {l.signer_email}</dd></div>
          {l.envelope_id && <div><dt>InfyStrat Sign</dt><dd>Envelope {l.envelope_id}</dd></div>}
        </dl>
        <iframe class="pdf" src={`/letters/${l.id}/pdf`} title={`PDF of ${l.reference}`}></iframe>
        <p class="muted"><a href={`/letters/${l.id}/pdf`} target="_blank" rel="noopener">Open the PDF in a new tab</a></p>
      </>
    ),
  });
};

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
                      <button class="small" type="submit">Save</button>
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
                        <button class="small" type="submit">Save</button>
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
