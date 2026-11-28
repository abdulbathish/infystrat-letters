import { serve } from "@hono/node-server";
import { createApp } from "./app.js";
import { entraConfigured, loadConfig } from "./config.js";
import { openDb } from "./db.js";
import { LetterRepo, Repo } from "./repo.js";
import { loadStudio } from "./studio/studio.js";
import { htmlToPagePngs, htmlToPdf } from "./letter/pdf.js";
import { SignClient } from "./sign/client.js";

const cfg = loadConfig();
const db = openDb(cfg.DATABASE_PATH);
const repo = new Repo(db);
const sign = cfg.SIGN_API_TOKEN ? new SignClient(cfg.SIGN_URL, cfg.SIGN_API_TOKEN) : null;
const app = createApp(cfg, repo, {
  letters: new LetterRepo(db),
  studio: loadStudio(),
  renderPdf: (html) => htmlToPdf(html, cfg.CHROMIUM_PATH),
  renderPreview: (html) => htmlToPagePngs(html, cfg.CHROMIUM_PATH),
  sign,
});

setInterval(() => repo.purgeExpiredSessions(), 3600_000).unref();

const server = serve({ fetch: app.fetch, port: cfg.PORT }, (info) => {
  console.log(`InfyStrat Letters listening on :${info.port} (${cfg.NODE_ENV}); Microsoft sign-in ${entraConfigured(cfg) ? "on" : "off"}; sending ${sign ? "on" : "off (no SIGN_API_TOKEN)"}`);
});

for (const sig of ["SIGINT", "SIGTERM"] as const) {
  process.on(sig, () => {
    server.close();
    db.close();
    process.exit(0);
  });
}
