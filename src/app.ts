import { Hono } from "hono";
import { serveStatic } from "@hono/node-server/serve-static";
import { csrf } from "hono/csrf";
import { HTTPException } from "hono/http-exception";
import { NONCE, secureHeaders } from "hono/secure-headers";
import type { Env } from "./auth.js";
import { authRoutes, sessionMiddleware } from "./auth.js";
import type { Config } from "./config.js";
import type { LetterRepo, Repo } from "./repo.js";
import type { LetterDeps } from "./letter/service.js";
import { letterRoutes } from "./routes/letters.js";
import { adminRoutes } from "./routes/admin.js";

export function createApp(cfg: Config, repo: Repo, letters: Omit<LetterDeps, "repo" | "appUrl"> & { letters: LetterRepo }): Hono<Env> {
  const app = new Hono<Env>();

  app.get("/healthz", (c) => c.json({ ok: true }));
  // Brand assets shared with InfyStrat Sign: logo, world map, fonts, icons.
  app.use("/brand/*", async (c, next) => {
    await next();
    c.header("cache-control", "public, max-age=604800");
  });
  app.use("/brand/*", serveStatic({ root: "./public" }));
  app.get("/favicon.ico", serveStatic({ path: "./public/brand/favicon.ico" }));

  app.use(
    "*",
    secureHeaders({
      contentSecurityPolicy: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'", NONCE],
        styleSrc: ["'self'", "'unsafe-inline'"],
        imgSrc: ["'self'", "data:"],
        formAction: ["'self'", "https://login.microsoftonline.com"],
        frameAncestors: ["'self'"],
      },
    }),
  );
  // Forms must come from our own origin.
  app.use("*", csrf({ origin: new URL(cfg.APP_URL).origin }));
  app.use("*", sessionMiddleware(cfg, repo));

  app.route("/", authRoutes(cfg, repo));
  app.route("/admin", adminRoutes(cfg, repo));

  app.route("/", letterRoutes({ ...letters, repo, appUrl: cfg.APP_URL }));

  app.notFound((c) => c.text("Not found", 404));
  app.onError((err, c) => {
    if (err instanceof HTTPException) return err.getResponse();
    console.error(err);
    return c.text("Something went wrong.", 500);
  });
  return app;
}
