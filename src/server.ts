import { serve } from "@hono/node-server";
import { createApp } from "./app.js";
import { entraConfigured, loadConfig } from "./config.js";
import { openDb } from "./db.js";
import { Repo } from "./repo.js";

const cfg = loadConfig();
const db = openDb(cfg.DATABASE_PATH);
const repo = new Repo(db);
const app = createApp(cfg, repo);

setInterval(() => repo.purgeExpiredSessions(), 3600_000).unref();

const server = serve({ fetch: app.fetch, port: cfg.PORT }, (info) => {
  console.log(`InfyStrat Letters listening on :${info.port} (${cfg.NODE_ENV}); Microsoft sign-in ${entraConfigured(cfg) ? "on" : "off"}`);
});

for (const sig of ["SIGINT", "SIGTERM"] as const) {
  process.on(sig, () => {
    server.close();
    db.close();
    process.exit(0);
  });
}
