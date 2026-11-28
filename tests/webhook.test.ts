import { describe, expect, it } from "vitest";
import { LETTER, ORIGIN, setup } from "./helpers.js";

async function sentLetter() {
  const t = setup();
  t.repo.upsertUser({ email: "maker@infystrat.com", name: "Maker", is_admin: false, is_creator: true, active: true });
  const cto = t.repo.getRoleByCode("CTO")!;
  t.repo.updateRole(cto.id, { title: "Chief Technology Officer", holder_name: "Ravi Kumar", holder_email: "ravi@infystrat.com", active: true });
  const ck = (await t.login("maker@infystrat.com"))!;
  const res = await t.app.request("/studio/submit", {
    method: "POST",
    headers: { origin: ORIGIN, cookie: ck, "content-type": "application/json" },
    body: JSON.stringify({ role: "CTO", letter: LETTER }),
  });
  const { id } = (await res.json()) as { id: number };
  await t.post(`/letters/${id}/send`, ck, {});
  const hook = (event: string, extra: Record<string, unknown> = {}, secret = "hook-secret", envelopeId = "env_1") =>
    t.app.request("/webhooks/sign", {
      method: "POST",
      headers: { "content-type": "application/json", "x-documenso-secret": secret },
      body: JSON.stringify({
        event,
        createdAt: "2026-11-28T21:00:00.000Z",
        webhookEndpoint: "https://letters.infystrat.com/webhooks/sign",
        payload: { id: 7, envelopeId, externalId: `letters:${id}`, title: "x", status: "COMPLETED", completedAt: null, recipients: [], ...extra },
      }),
    });
  return { ...t, ck, id, hook };
}

const settle = () => new Promise((r) => setTimeout(r, 10));

describe("InfyStrat Sign webhook", () => {
  it("refuses calls without the right secret", async () => {
    const t = await sentLetter();
    expect((await t.hook("DOCUMENT_COMPLETED", {}, "wrong")).status).toBe(401);
    expect((await t.hook("DOCUMENT_COMPLETED", {}, "")).status).toBe(401);
    expect(t.letters.get(t.id)!.status).toBe("pending");
  });

  it("is off when no secret is set", async () => {
    const t = setup({ SIGN_WEBHOOK_SECRET: "" });
    const res = await t.app.request("/webhooks/sign", { method: "POST", headers: { "content-type": "application/json", "x-documenso-secret": "" }, body: "{}" });
    expect(res.status).toBe(503);
  });

  it("notes when the signer opens the letter", async () => {
    const t = await sentLetter();
    expect((await t.hook("DOCUMENT_OPENED")).status).toBe(200);
    expect(t.letters.get(t.id)!.opened_at).toBe("2026-11-28T21:00:00.000Z");
    expect(await (await t.get(`/letters/${t.id}`, t.ck)).text()).toContain("They opened it");
  });

  it("marks the letter signed, keeps the signed PDF and serves it", async () => {
    const t = await sentLetter();
    expect((await t.hook("DOCUMENT_COMPLETED", { completedAt: "2026-11-28T21:05:00.000Z" })).status).toBe(200);
    await settle();
    const l = t.letters.get(t.id)!;
    expect(l.status).toBe("completed");
    expect(l.completed_at).toBe("2026-11-28T21:05:00.000Z");
    expect(t.sign.downloads).toEqual(["env_1"]);
    const pdf = await t.get(`/letters/${t.id}/signed`, t.ck);
    expect(pdf.headers.get("content-type")).toBe("application/pdf");
    expect(await pdf.text()).toBe("%PDF signed env_1");
    // Sign retries: a repeat changes nothing and does not fetch again.
    await t.hook("DOCUMENT_COMPLETED");
    await settle();
    expect(t.sign.downloads).toHaveLength(1);
    expect(t.repo.recentAudit(50).filter((a) => a.action === "letter signed")).toHaveLength(1);
  });

  it("fetches the signed PDF later if Sign could not give it at completion", async () => {
    const t = await sentLetter();
    t.sign.downloadFail = "busy";
    await t.hook("DOCUMENT_COMPLETED");
    await settle();
    expect(t.letters.get(t.id)!.status).toBe("completed");
    expect(t.letters.get(t.id)!.last_error).toContain("could not be fetched");
    t.sign.downloadFail = null;
    expect((await t.get(`/letters/${t.id}/signed`, t.ck)).status).toBe(200);
  });

  it("records a decline with the signer's reason", async () => {
    const t = await sentLetter();
    await t.hook("DOCUMENT_REJECTED", { recipients: [{ email: "ravi@infystrat.com", rejectionReason: "Wrong salary" }] });
    const l = t.letters.get(t.id)!;
    expect(l.status).toBe("declined");
    expect(l.last_error).toBe("Declined: Wrong salary");
    expect((await t.get(`/letters/${t.id}/signed`, t.ck)).status).toBe(404);
  });

  it("records a cancel and ignores other events", async () => {
    const t = await sentLetter();
    expect(await (await t.hook("DOCUMENT_SENT")).json()).toMatchObject({ ignored: "DOCUMENT_SENT" });
    await t.hook("DOCUMENT_CANCELLED");
    expect(t.letters.get(t.id)!.status).toBe("cancelled");
  });

  it("ignores calls whose envelope does not match the letter", async () => {
    const t = await sentLetter();
    const res = await t.hook("DOCUMENT_COMPLETED", {}, "hook-secret", "env_someone_else");
    expect(await res.json()).toMatchObject({ ignored: expect.any(String) });
    expect(t.letters.get(t.id)!.status).toBe("pending");
  });
});
