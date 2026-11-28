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
import { webhookRoutes } from "./sign/webhook.js";
import { graphDirectory } from "./directory.js";
import { entraConfigured } from "./config.js";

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

  // Server-to-server: checked by its shared secret, not by session or origin.
  app.route("/", webhookRoutes({ repo, letters: letters.letters, sign: letters.sign, secret: cfg.SIGN_WEBHOOK_SECRET }));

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

  const directory =
    letters.directory !== undefined
      ? letters.directory
      : entraConfigured(cfg) && cfg.DIRECTORY_SEARCH === "1"
        ? graphDirectory({ tenantId: cfg.ENTRA_TENANT_ID, clientId: cfg.ENTRA_CLIENT_ID, clientSecret: cfg.ENTRA_CLIENT_SECRET })
        : null;
  app.route("/", letterRoutes({ ...letters, repo, appUrl: cfg.APP_URL, signerOtp: cfg.SIGN_SIGNER_OTP === "1", directory }));

  app.notFound((c) => c.text("Not found", 404));
  app.onError((err, c) => {
    if (err instanceof HTTPException) return err.getResponse();
    console.error(err);
    return c.text("Something went wrong.", 500);
  });
  return app;
}
