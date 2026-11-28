import { describe, expect, it } from "vitest";
import { checkIdToken } from "../src/auth.js";
import { loadConfig } from "../src/config.js";
import { setup } from "./helpers.js";

describe("config", () => {
  it("refuses dev login and missing Entra settings in production", () => {
    expect(() => loadConfig({ NODE_ENV: "production", APP_URL: "https://letters.infystrat.com", DEV_LOGIN: "1" })).toThrow(/DEV_LOGIN/);
    expect(() => loadConfig({ NODE_ENV: "production", APP_URL: "https://letters.infystrat.com" })).toThrow(/ENTRA_CLIENT_ID/);
  });
  it("lower-cases lists", () => {
    const c = loadConfig({ APP_URL: "http://x", BOOTSTRAP_ADMINS: " A@InfyStrat.com , b@infystrat.com" });
    expect(c.BOOTSTRAP_ADMINS).toEqual(["a@infystrat.com", "b@infystrat.com"]);
    expect(c.ALLOWED_DOMAINS).toEqual(["infystrat.com"]);
  });
});

describe("sign-in and access", () => {
  it("lets the bootstrap admin in and keeps strangers out", async () => {
    const t = setup();
    expect(await t.login("boss@infystrat.com")).toBeTruthy();
    expect(await t.login("someone@infystrat.com")).toBeNull();
    expect(await t.login("boss@gmail.com")).toBeNull();
  });

  it("sends anonymous visitors to the sign-in page", async () => {
    const t = setup();
    const res = await t.get("/");
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toBe("/signin");
  });

  it("admits a creator but keeps them out of admin pages", async () => {
    const t = setup();
    t.repo.upsertUser({ email: "maker@infystrat.com", name: "Maker", is_admin: false, is_creator: true, active: true });
    const ck = (await t.login("maker@infystrat.com"))!;
    expect((await t.get("/", ck)).status).toBe(200);
    expect((await t.get("/admin/roles", ck)).status).toBe(403);
  });

  it("ends the session at once when a person is turned off", async () => {
    const t = setup();
    t.repo.upsertUser({ email: "maker@infystrat.com", name: "", is_admin: false, is_creator: true, active: true });
    const ck = (await t.login("maker@infystrat.com"))!;
    t.repo.upsertUser({ email: "maker@infystrat.com", name: "", is_admin: false, is_creator: true, active: false });
    expect((await t.get("/", ck)).status).toBe(302);
  });

  it("signs out", async () => {
    const t = setup();
    const ck = (await t.login("boss@infystrat.com"))!;
    await t.post("/auth/logout", ck, {});
    expect((await t.get("/", ck)).status).toBe(302);
  });

  it("does not offer dev login when it is off", async () => {
    const t = setup({ DEV_LOGIN: "0" });
    expect(await t.login("boss@infystrat.com")).toBeNull();
  });
});

describe("Entra ID token checks", () => {
  const cfg = loadConfig({ APP_URL: "http://x", ENTRA_TENANT_ID: "tid-1", ENTRA_CLIENT_ID: "cid-1", ENTRA_CLIENT_SECRET: "s" });
  const good = { aud: "cid-1", tid: "tid-1", exp: 2_000_000_000, preferred_username: "Ann@InfyStrat.com", name: "Ann" };
  it("accepts our tenant and app", () => {
    expect(checkIdToken(good, cfg, 1_900_000_000)).toEqual({ email: "ann@infystrat.com", name: "Ann" });
  });
  it("rejects another tenant, another app or an expired token", () => {
    expect(checkIdToken({ ...good, tid: "other" }, cfg, 1_900_000_000)).toBeNull();
    expect(checkIdToken({ ...good, aud: "other" }, cfg, 1_900_000_000)).toBeNull();
    expect(checkIdToken(good, cfg, 2_100_000_000)).toBeNull();
  });
});

describe("admin: roles", () => {
  it("comes with the standard roles", () => {
    const t = setup();
    expect(t.repo.listRoles().map((r) => r.code)).toEqual(["CEO", "MD", "CFO", "CTO", "CHRO", "HR", "OPS"]);
  });

  it("assigns a signer to a role and records it", async () => {
    const t = setup();
    const ck = (await t.login("boss@infystrat.com"))!;
    const cto = t.repo.getRoleByCode("CTO")!;
    const res = await t.post(`/admin/roles/${cto.id}`, ck, { title: "Chief Technology Officer", holder_name: "Ravi K", holder_email: "Ravi@InfyStrat.com", active: "on" });
    expect(res.status).toBe(303);
    expect(t.repo.getRoleByCode("CTO")!.holder_email).toBe("ravi@infystrat.com");
    expect(t.repo.recentAudit()[0]!.detail).toContain("signer no one → ravi@infystrat.com");
  });

  it("adds a role and refuses a duplicate code or a bad email", async () => {
    const t = setup();
    const ck = (await t.login("boss@infystrat.com"))!;
    expect((await t.post("/admin/roles", ck, { code: "coo", title: "Chief Operating Officer" })).status).toBe(303);
    expect(t.repo.getRoleByCode("COO")?.title).toBe("Chief Operating Officer");
    expect((await t.post("/admin/roles", ck, { code: "COO", title: "Again" })).status).toBe(400);
    expect((await t.post("/admin/roles", ck, { code: "X1", title: "T", holder_email: "not-an-email" })).status).toBe(400);
  });

  it("refuses form posts from another site", async () => {
    const t = setup();
    const ck = (await t.login("boss@infystrat.com"))!;
    const res = await t.post("/admin/roles", ck, { code: "EVIL", title: "x" }, "https://evil.example");
    expect(res.status).toBe(403);
    expect(t.repo.getRoleByCode("EVIL")).toBeUndefined();
  });

  it("escapes what people type", async () => {
    const t = setup();
    const ck = (await t.login("boss@infystrat.com"))!;
    await t.post("/admin/roles", ck, { code: "XSS", title: "<script>alert(1)</script>" });
    const html = await (await t.get("/admin/roles", ck)).text();
    expect(html).not.toContain("<script>alert(1)</script>");
    expect(html).toContain("&lt;script&gt;");
  });
});

describe("admin: people", () => {
  it("adds a creator who can then sign in", async () => {
    const t = setup();
    const ck = (await t.login("boss@infystrat.com"))!;
    expect((await t.post("/admin/people", ck, { email: "New@InfyStrat.com", name: "New", is_creator: "on", active: "on" })).status).toBe(303);
    expect(await t.login("new@infystrat.com")).toBeTruthy();
  });

  it("only accepts allowed domains", async () => {
    const t = setup();
    const ck = (await t.login("boss@infystrat.com"))!;
    expect((await t.post("/admin/people", ck, { email: "x@gmail.com", is_creator: "on", active: "on" })).status).toBe(400);
  });

  it("will not remove the last admin", async () => {
    const t = setup({ BOOTSTRAP_ADMINS: "" });
    t.repo.upsertUser({ email: "only@infystrat.com", name: "", is_admin: true, is_creator: false, active: true });
    const ck = (await t.login("only@infystrat.com"))!;
    const res = await t.post("/admin/people", ck, { email: "only@infystrat.com", active: "on" });
    expect(res.status).toBe(400);
    expect(t.repo.getUser("only@infystrat.com")!.is_admin).toBe(1);
  });
});
