import { createApp } from "../src/app.js";
import { loadConfig } from "../src/config.js";
import { openDb } from "../src/db.js";
import { Repo } from "../src/repo.js";

export const ORIGIN = "http://localhost:3000";

export function setup(env: Record<string, string> = {}) {
  const cfg = loadConfig({ NODE_ENV: "test", APP_URL: ORIGIN, DEV_LOGIN: "1", BOOTSTRAP_ADMINS: "boss@infystrat.com", ...env });
  const repo = new Repo(openDb(":memory:"));
  const app = createApp(cfg, repo);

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

  return { cfg, repo, app, login, post, get };
}
