import { createApp } from "../src/app.js";
import { loadConfig } from "../src/config.js";
import { openDb } from "../src/db.js";
import { readFileSync } from "node:fs";
import { LetterRepo, Repo } from "../src/repo.js";
import { loadStudio } from "../src/studio/studio.js";
import type { SendRequest, SignApi } from "../src/sign/client.js";

export const FIXTURE_PDF = readFileSync(new URL("./fixtures/letter-two-pages.pdf", import.meta.url));

export class FakeSign implements SignApi {
  sent: SendRequest[] = [];
  fail: string | null = null;
  async send(req: SendRequest) {
    if (this.fail) throw new Error(this.fail);
    this.sent.push(req);
    return `env_${this.sent.length}`;
  }
  downloads: string[] = [];
  downloadFail: string | null = null;
  async downloadSigned(envelopeId: string) {
    this.downloads.push(envelopeId);
    if (this.downloadFail) throw new Error(this.downloadFail);
    return Buffer.from(`%PDF signed ${envelopeId}`);
  }
}

export const ORIGIN = "http://localhost:3000";

export function setup(env: Record<string, string> = {}, opts: { noSign?: boolean } = {}) {
  const cfg = loadConfig({ NODE_ENV: "test", APP_URL: ORIGIN, DEV_LOGIN: "1", BOOTSTRAP_ADMINS: "boss@infystrat.com", SIGN_WEBHOOK_SECRET: "hook-secret", ...env });
  const db = openDb(":memory:");
  const repo = new Repo(db);
  const letters = new LetterRepo(db);
  const sign = new FakeSign();
  const rendered: string[] = [];
  const app = createApp(cfg, repo, {
    letters,
    studio: loadStudio(),
    sign: opts.noSign ? null : sign,
    renderPdf: async (html) => {
      rendered.push(html);
      return FIXTURE_PDF;
    },
    renderPreview: async () => [Buffer.from("png page 1"), Buffer.from("png page 2")],
    directory: {
      search: async (q) =>
        "priya sharma".includes(q) ? [{ email: "priya.sharma@infystrat.com", name: "Priya Sharma", note: "Finance" }] : [],
    },
  });

  async function login(email: string): Promise<string | null> {
    const res = await app.request("/auth/dev-login", {
      method: "POST",
      headers: { origin: ORIGIN, "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ email }),
    });
    const cookie = res.headers.get("set-cookie");
    if (!cookie || !cookie.startsWith("letters_session=")) return null;
    return cookie.split(";")[0]!;
  }

  function post(path: string, cookie: string, form: Record<string, string>, origin = ORIGIN) {
    return app.request(path, {
      method: "POST",
      headers: { origin, cookie, "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams(form),
    });
  }

  const get = (path: string, cookie?: string) => app.request(path, { headers: cookie ? { cookie } : {} });

  return { cfg, repo, letters, sign, rendered, app, login, post, get };
}

/** A filled-in Letter Studio letter, as the editor submits it. */
export const LETTER = {
  tpl: "general",
  dept: "Human Resources",
  email: "business@infystrat.com",
  office: "johannesburg",
  oCompany: "InfyStrat Software Services",
  oOffice: "Global HQ · 14 Eglin Road, Sunninghill, Sandton, Johannesburg 2191, South Africa",
  oPhone: "+27 010 109 4100",
  oEmail: "business@infystrat.com",
  oWeb: "www.infystrat.com",
  type: "Letter",
  cls: "internal",
  clsText: "Internal. Not for distribution outside InfyStrat.",
  ref: "Given when you submit",
  date: "2026-11-28",
  rName: "Jane Doe",
  rAddr: "12 Main Road\nSandton",
  subject: "Experience letter",
  salutation: "Dear Jane,",
  body: "First paragraph.\n\nSecond paragraph.",
  closing: "Yours sincerely,",
  sName: "Someone typed in the browser",
  sTitle: "Anything",
  sOrg: "Human Resources, InfyStrat Software Services",
  sigMode: "typed",
  sigImg: "data:image/png;base64,AAAA",
  two: true,
  s2Name: "Second",
};
