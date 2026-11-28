import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { locateFields } from "../src/letter/locate.js";
import { htmlToPdf } from "../src/letter/pdf.js";
import { MARKERS, renderLetterHtml } from "../src/letter/template.js";
import { FIXTURE_PDF, setup } from "./helpers.js";

const form = {
  role: "CTO",
  department: "HR",
  contactEmail: "business@infystrat.com",
  classification: "Confidential",
  date: "2026-11-28",
  title: "Experience letter",
  recipientName: "Jane Doe",
  recipientLines: "12 Main Road\nSandton",
  greeting: "Dear Jane,",
  body: "First paragraph.\n\nSecond paragraph.",
  closing: "Yours sincerely,",
};

async function ready() {
  const t = setup();
  t.repo.upsertUser({ email: "maker@infystrat.com", name: "Maker", is_admin: false, is_creator: true, active: true });
  const cto = t.repo.getRoleByCode("CTO")!;
  t.repo.updateRole(cto.id, { title: "Chief Technology Officer", holder_name: "Ravi Kumar", holder_email: "ravi@infystrat.com", active: true });
  const ck = (await t.login("maker@infystrat.com"))!;
  return { ...t, ck };
}

const idFrom = (res: Response) => Number(res.headers.get("location")!.split("/").pop());

describe("signature placement", () => {
  it("finds both boxes on the last page of a two-page letter", async () => {
    const p = await locateFields(FIXTURE_PDF);
    expect(p.pageCount).toBe(2);
    expect(p.signature.page).toBe(2);
    expect(p.date.page).toBe(2);
    expect(p.signature.positionX).toBeCloseTo(8.57, 0);
    expect(p.date.positionY).toBeGreaterThan(p.signature.positionY + p.signature.height);
    expect(p.signature.width).toBeCloseTo((62 / 210) * 100, 1);
  });

  it.runIf(existsSync(process.env.CHROMIUM_PATH ?? "/nonexistent"))("prints a real letter and places the boxes", async () => {
    const html = renderLetterHtml({ ...form, reference: "HR/LTR/2026/0001", classification: "Internal", signerName: "Ravi", signerTitle: "CTO" });
    const p = await locateFields(await htmlToPdf(html, process.env.CHROMIUM_PATH!));
    expect(p.pageCount).toBe(1);
    expect(p.signature.positionY).toBeGreaterThan(20);
  }, 60_000);
});

describe("letter template", () => {
  it("escapes everything people type and carries the markers", () => {
    const html = renderLetterHtml({ ...form, title: "<img src=x onerror=alert(1)>", body: "a <b>bold</b> claim", reference: "HR/LTR/2026/0001", classification: "Internal", signerName: "R", signerTitle: "T" });
    expect(html).not.toContain("<img src=x");
    expect(html).not.toContain("<b>bold</b>");
    expect(html).toContain(MARKERS.signature);
    expect(html).toContain(MARKERS.date);
    expect(html).toContain("28 November 2026");
  });
});

describe("making and sending a letter", () => {
  it("drafts a letter with the next reference and the role's signer", async () => {
    const t = await ready();
    const res = await t.post("/letters", t.ck, form);
    expect(res.status).toBe(303);
    const l = t.letters.get(idFrom(res))!;
    expect(l.reference).toBe("HR/LTR/2026/0001");
    expect(l.status).toBe("draft");
    expect(l.signer_email).toBe("ravi@infystrat.com");
    expect(t.rendered[0]).toContain("Ravi Kumar");
    const second = await t.post("/letters", t.ck, form);
    expect(t.letters.get(idFrom(second))!.reference).toBe("HR/LTR/2026/0002");
  });

  it("refuses a role with no one assigned", async () => {
    const t = await ready();
    const res = await t.post("/letters", t.ck, { ...form, role: "CEO" });
    expect(res.status).toBe(400);
    expect(await res.text()).toContain("No one is assigned to CEO");
  });

  it("sends a draft once, with the fields where the boxes are", async () => {
    const t = await ready();
    const id = idFrom(await t.post("/letters", t.ck, form));
    const res = await t.post(`/letters/${id}/send`, t.ck, {});
    expect(res.status).toBe(303);
    expect(t.sign.sent).toHaveLength(1);
    const sent = t.sign.sent[0]!;
    expect(sent.signer).toEqual({ name: "Ravi Kumar", email: "ravi@infystrat.com" });
    expect(sent.signature.page).toBe(2);
    expect(sent.externalId).toBe(`letters:${id}`);
    const l = t.letters.get(id)!;
    expect(l.status).toBe("pending");
    expect(l.envelope_id).toBe("env_1");
    expect((await t.post(`/letters/${id}/send`, t.ck, {})).status).toBe(400);
    expect(t.sign.sent).toHaveLength(1);
  });

  it("keeps the draft and shows the error when Sign refuses", async () => {
    const t = await ready();
    const id = idFrom(await t.post("/letters", t.ck, form));
    t.sign.fail = "InfyStrat Sign /envelope/create failed (401): Unauthorized";
    const res = await t.post(`/letters/${id}/send`, t.ck, {});
    expect(res.status).toBe(400);
    expect(await res.text()).toContain("401");
    expect(t.letters.get(id)!.status).toBe("draft");
  });

  it("does not offer sending without a Sign token", async () => {
    const t = setup({}, { noSign: true });
    t.repo.upsertUser({ email: "maker@infystrat.com", name: "", is_admin: false, is_creator: true, active: true });
    const cto = t.repo.getRoleByCode("CTO")!;
    t.repo.updateRole(cto.id, { title: "CTO", holder_name: "R", holder_email: "r@infystrat.com", active: true });
    const ck = (await t.login("maker@infystrat.com"))!;
    const id = idFrom(await t.post("/letters", ck, form));
    expect((await t.post(`/letters/${id}/send`, ck, {})).status).toBe(400);
  });

  it("keeps letters private to their creator and admins", async () => {
    const t = await ready();
    const id = idFrom(await t.post("/letters", t.ck, form));
    t.repo.upsertUser({ email: "other@infystrat.com", name: "", is_admin: false, is_creator: true, active: true });
    const other = (await t.login("other@infystrat.com"))!;
    expect((await t.get(`/letters/${id}`, other)).status).toBe(404);
    expect((await t.get(`/letters/${id}/pdf`, other)).status).toBe(404);
    const boss = (await t.login("boss@infystrat.com"))!;
    expect((await t.get(`/letters/${id}/pdf`, boss)).headers.get("content-type")).toBe("application/pdf");
  });

  it("deletes drafts but not sent letters", async () => {
    const t = await ready();
    const a = idFrom(await t.post("/letters", t.ck, form));
    const b = idFrom(await t.post("/letters", t.ck, form));
    await t.post(`/letters/${b}/send`, t.ck, {});
    await t.post(`/letters/${a}/delete`, t.ck, {});
    await t.post(`/letters/${b}/delete`, t.ck, {});
    expect(t.letters.get(a)).toBeUndefined();
    expect(t.letters.get(b)?.status).toBe("pending");
  });

  it("keeps admins who are not creators from making letters", async () => {
    const t = setup();
    const ck = (await t.login("boss@infystrat.com"))!;
    expect((await t.get("/letters/new", ck)).status).toBe(403);
    expect((await t.post("/letters", ck, form)).status).toBe(400);
  });
});
