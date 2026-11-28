import { MicrosoftEntraId, decodeIdToken, generateCodeVerifier, generateState } from "arctic";
import type { Context, MiddlewareHandler } from "hono";
import { getCookie, setCookie, deleteCookie } from "hono/cookie";
import { Hono } from "hono";
import type { Config } from "./config.js";
import { entraConfigured } from "./config.js";
import type { Repo } from "./repo.js";
import { SignInPage } from "./views/pages.js";

export interface Me {
  email: string;
  name: string;
  isAdmin: boolean;
  isCreator: boolean;
}

export type Env = { Variables: { me: Me | null; secureHeadersNonce?: string } };

export function emailDomain(email: string): string {
  return email.slice(email.lastIndexOf("@") + 1).toLowerCase();
}

/** Who this email is right now. Read from the database on every request, so removing someone takes effect at once. */
export function resolveAccess(cfg: Config, repo: Repo, email: string, name = ""): Me | null {
  const e = email.trim().toLowerCase();
  if (!e.includes("@") || !cfg.ALLOWED_DOMAINS.includes(emailDomain(e))) return null;
  const bootstrap = cfg.BOOTSTRAP_ADMINS.includes(e);
  const u = repo.getUser(e);
  const active = u?.active === 1;
  const isAdmin = bootstrap || (active && u!.is_admin === 1);
  const isCreator = active && u!.is_creator === 1;
  if (!isAdmin && !isCreator) return null;
  return { email: e, name: u?.name || name, isAdmin, isCreator };
}

export function sessionCookieName(cfg: Config): string {
  return cfg.APP_URL.startsWith("https://") ? "__Host-letters_session" : "letters_session";
}

const secure = (cfg: Config) => cfg.APP_URL.startsWith("https://");

export function sessionMiddleware(cfg: Config, repo: Repo): MiddlewareHandler<Env> {
  const name = sessionCookieName(cfg);
  return async (c, next) => {
    c.set("me", null);
    const token = getCookie(c, name);
    if (token) {
      const s = repo.getSession(token);
      const me = s ? resolveAccess(cfg, repo, s.email, s.name) : null;
      if (me) c.set("me", me);
      else {
        if (s) repo.deleteSession(token);
        deleteCookie(c, name, { path: "/", secure: secure(cfg) });
      }
    }
    await next();
  };
}

export const requireUser: MiddlewareHandler<Env> = async (c, next) => {
  if (!c.get("me")) return c.redirect("/signin");
  await next();
};

export const requireAdmin: MiddlewareHandler<Env> = async (c, next) => {
  const me = c.get("me");
  if (!me) return c.redirect("/signin");
  if (!me.isAdmin) return c.text("Only admins can open this page.", 403);
  await next();
};

function startSession(c: Context<Env>, cfg: Config, repo: Repo, me: Me) {
  const token = repo.createSession(me.email, me.name, cfg.SESSION_HOURS);
  repo.recordLogin(me.email, me.name);
  repo.audit(me.email, "sign-in");
  setCookie(c, sessionCookieName(cfg), token, {
    path: "/",
    httpOnly: true,
    secure: secure(cfg),
    sameSite: "Lax",
    maxAge: Math.floor(cfg.SESSION_HOURS * 3600),
  });
}

const SIGNIN_ERRORS: Record<string, string> = {
  denied: "This account is not on the list of people who can use InfyStrat Letters. Ask an admin to add you.",
  failed: "Sign-in did not complete. Please try again.",
  unavailable: "Microsoft sign-in is not set up on this server yet.",
};

/** Claims we rely on from a Microsoft Entra ID token. */
interface EntraClaims {
  aud?: string;
  tid?: string;
  exp?: number;
  email?: string;
  preferred_username?: string;
  name?: string;
}

export function checkIdToken(claims: EntraClaims, cfg: Config, nowSec = Date.now() / 1000): { email: string; name: string } | null {
  if (claims.aud !== cfg.ENTRA_CLIENT_ID) return null;
  if (claims.tid !== cfg.ENTRA_TENANT_ID) return null;
  if (typeof claims.exp !== "number" || claims.exp < nowSec) return null;
  const email = (claims.email || claims.preferred_username || "").toLowerCase();
  if (!email.includes("@")) return null;
  return { email, name: claims.name ?? "" };
}

export function authRoutes(cfg: Config, repo: Repo): Hono<Env> {
  const r = new Hono<Env>();
  const entra = entraConfigured(cfg)
    ? new MicrosoftEntraId(cfg.ENTRA_TENANT_ID, cfg.ENTRA_CLIENT_ID, cfg.ENTRA_CLIENT_SECRET, new URL("/auth/callback", cfg.APP_URL).toString())
    : null;
  const devLogin = cfg.DEV_LOGIN && cfg.NODE_ENV !== "production";
  const tmp = { path: "/auth", httpOnly: true, secure: secure(cfg), sameSite: "Lax" as const, maxAge: 600 };

  r.get("/signin", (c) => {
    if (c.get("me")) return c.redirect("/");
    const err = SIGNIN_ERRORS[c.req.query("error") ?? ""];
    return c.html(SignInPage({ error: err, microsoft: Boolean(entra), devLogin }));
  });

  r.get("/auth/login", (c) => {
    if (!entra) return c.redirect("/signin?error=unavailable");
    const state = generateState();
    const verifier = generateCodeVerifier();
    const url = entra.createAuthorizationURL(state, verifier, ["openid", "profile", "email"]);
    url.searchParams.set("prompt", "select_account");
    setCookie(c, "oauth_state", state, tmp);
    setCookie(c, "oauth_verifier", verifier, tmp);
    return c.redirect(url.toString());
  });

  r.get("/auth/callback", async (c) => {
    if (!entra) return c.redirect("/signin?error=unavailable");
    const state = getCookie(c, "oauth_state");
    const verifier = getCookie(c, "oauth_verifier");
    deleteCookie(c, "oauth_state", { path: "/auth", secure: secure(cfg) });
    deleteCookie(c, "oauth_verifier", { path: "/auth", secure: secure(cfg) });
    const code = c.req.query("code");
    if (!state || !verifier || !code || c.req.query("state") !== state) return c.redirect("/signin?error=failed");
    let who: { email: string; name: string } | null = null;
    try {
      const tokens = await entra.validateAuthorizationCode(code, verifier);
      who = checkIdToken(decodeIdToken(tokens.idToken()) as EntraClaims, cfg);
    } catch (e) {
      console.error("sign-in failed:", e instanceof Error ? e.message : e);
    }
    if (!who) return c.redirect("/signin?error=failed");
    const me = resolveAccess(cfg, repo, who.email, who.name);
    if (!me) {
      repo.audit(who.email, "sign-in refused");
      return c.redirect("/signin?error=denied");
    }
    startSession(c, cfg, repo, me);
    return c.redirect("/");
  });

  if (devLogin) {
    r.post("/auth/dev-login", async (c) => {
      const form = await c.req.parseBody();
      const me = resolveAccess(cfg, repo, String(form.email ?? ""));
      if (!me) return c.redirect("/signin?error=denied");
      startSession(c, cfg, repo, me);
      return c.redirect("/");
    });
  }

  r.post("/auth/logout", (c) => {
    const name = sessionCookieName(cfg);
    const token = getCookie(c, name);
    if (token) repo.deleteSession(token);
    deleteCookie(c, name, { path: "/", secure: secure(cfg) });
    return c.redirect("/signin");
  });

  return r;
}
