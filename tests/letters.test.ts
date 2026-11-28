import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { locateFields } from "../src/letter/locate.js";
import { MARKERS } from "../src/letter/markers.js";
import { htmlToPagePngs, htmlToPdf } from "../src/letter/pdf.js";
import { loadStudio, scriptJson } from "../src/studio/studio.js";
import { FIXTURE_PDF, LETTER, ORIGIN, setup } from "./helpers.js";


async function ready() {
  const t = setup();
  t.repo.upsertUser({ email: "maker@infystrat.com", name: "Maker", is_admin: false, is_creator: true, active: true });
  const cto = t.repo.getRoleByCode("CTO")!;
  t.repo.updateRole(cto.id, { title: "Chief Technology Officer", holder_name: "Ravi Kumar", holder_email: "ravi@infystrat.com", active: true });
  const ck = (await t.login("maker@infystrat.com"))!;
  const submit = async (letter: Record<string, unknown> = {}, role = "CTO", cookie = ck) => {
    const res = await t.app.request("/studio/submit", {
      method: "POST",
      headers: { origin: ORIGIN, cookie, "content-type": "application/json" },
      body: JSON.stringify({ role, letter: { ...LETTER, ...letter } }),
    });
    const out = (await res.json()) as { id?: number; error?: string };
    return { res, id: out.id!, error: out.error };
  };
  return { ...t, ck, submit };
}

const studio = loadStudio();

describe("signature placement", () => {
  it("finds both boxes on the last page of a two-page letter", async () => {
    const p = await locateFields(FIXTURE_PDF);
    expect(p.pageCount).toBe(2);
    expect(p.signature.page).toBe(2);
    expect(p.date.page).toBe(2);
    expect(p.date.positionY).toBeGreaterThan(p.signature.positionY + p.signature.height);
    expect(p.signature.width).toBeCloseTo((62 / 210) * 100, 1);
  });

  it.runIf(existsSync(process.env.CHROMIUM_PATH ?? "/nonexistent"))("prints a Studio letter without the watermark and places the boxes", async () => {
    const pdf = await htmlToPdf(studio.printHtml({ ...LETTER, ref: "HR/LTR/2026/01", sigMode: "line", two: false, sigImg: "" }), process.env.CHROMIUM_PATH!);
    const p = await locateFields(pdf);
    expect(p.pageCount).toBe(1);
    expect(p.signature.positionY).toBeGreaterThan(30);
    expect(p.date.positionY).toBeGreaterThan(p.signature.positionY + p.signature.height);
    const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
    const doc = await pdfjs.getDocument({ data: new Uint8Array(pdf) }).promise;
    const text = (await (await doc.getPage(1)).getTextContent()).items.map((i) => ("str" in i ? i.str : "")).join(" ");
    expect(text).toContain("HR/LTR/2026/01");
    expect(text).toContain("Experience letter");
    expect(text).not.toMatch(/unsigned/i);
  }, 60_000);

  it.runIf(existsSync(process.env.CHROMIUM_PATH ?? "/nonexistent"))("makes watermarked page images for the preview", async () => {
    const pngs = await htmlToPagePngs(studio.previewHtml({ ...LETTER, ref: "HR/LTR/2026/01", sigMode: "line", two: false, sigImg: "" }), process.env.CHROMIUM_PATH!);
    expect(pngs).toHaveLength(1);
    expect(pngs[0]!.subarray(1, 4).toString()).toBe("PNG");
    expect(studio.previewHtml(LETTER)).toContain("__LETTERS_PREVIEW__=true");
  }, 60_000);
});

describe("the Studio page", () => {
  it("applies every patch and keeps Google Fonts out", () => {
    const html = studio.printHtml(LETTER);
    expect(html).toContain("window.__LETTERS_PRINT__");
    expect(html).toContain(MARKERS.signature);
    expect(html).not.toContain("fonts.googleapis.com");
    expect(html.indexOf("<!doctype html>")).toBe(0);
  });

  it("puts letter data into the page without breaking out of the script", () => {
    expect(scriptJson({ a: "</script><script>alert(1)</script>" })).not.toContain("</script>");
  });

  it("serves the editor to creators with a nonce on every script", async () => {
    const t = await ready();
    const res = await t.get("/studio", t.ck);
    expect(res.status).toBe(200);
    const nonce = /script-src[^;]*'nonce-([^']+)'/.exec(res.headers.get("content-security-policy") ?? "")?.[1];
    expect(nonce).toBeTruthy();
    const html = await res.text();
    const scripts = html.match(/<script[^>]*>/g)!;
    expect(scripts.length).toBe(3);
    for (const s of scripts) expect(s).toContain(`nonce="${nonce}"`);
    expect(html).toContain("Ravi Kumar");
    expect(html).toContain("Submit for signature");
  });

  it("keeps people who are not creators out", async () => {
    const t = setup();
    const ck = (await t.login("boss@infystrat.com"))!;
    expect((await t.get("/studio", ck)).status).toBe(403);
    expect((await t.get("/studio")).status).toBe(302);
  });
});

describe("making and sending a letter", () => {
  it("drafts a letter with the next reference and the role's signer, whatever the browser sent", async () => {
    const t = await ready();
    const { res, id } = await t.submit();
    expect(res.status).toBe(200);
    const l = t.letters.get(id)!;
    expect(l.reference).toBe("HR/LTR/2026/01");
    expect(l.status).toBe("draft");
    expect(l.title).toBe("Experience letter");
    expect(l.signer_email).toBe("ravi@infystrat.com");
    const printed = t.rendered[0]!;
    expect(printed).toContain('"ref":"HR/LTR/2026/01"');
    expect(printed).toContain('"sName":"Ravi Kumar"');
    expect(printed).toContain('"sTitle":"Chief Technology Officer"');
    expect(printed).toContain('"sigMode":"line"');
    expect(printed).toContain('"two":false');
    expect(printed).not.toContain("Someone typed");
    expect(printed).not.toContain("data:image/png;base64,AAAA");
    expect(t.letters.get((await t.submit()).id)!.reference).toBe("HR/LTR/2026/02");
    expect(t.letters.get((await t.submit({ dept: "Finance" })).id)!.reference).toBe("FIN/LTR/2026/01");
    expect(t.letters.get((await t.submit({ dept: "Other", deptCustom: "Sales" })).id)!.reference).toBe("GEN/LTR/2026/01");
  });

  it("sends the signed letter to the addressee and the creator", async () => {
    const t = await ready();
    const { id } = await t.submit({ rEmail: "Jane@Example.com" });
    await t.post(`/letters/${id}/send`, t.ck, {});
    expect(t.sign.sent[0]!.copies).toEqual([
      { email: "jane@example.com", name: "Jane Doe" },
      { email: "maker@infystrat.com", name: "maker@infystrat.com" },
    ]);
    expect((await t.submit({ rEmail: "not an email" })).res.status).toBe(400);
  });

  it("shows watermarked page images and never serves the unsigned PDF", async () => {
    const t = await ready();
    const { id } = await t.submit();
    const page = await (await t.get(`/letters/${id}`, t.ck)).text();
    expect(page).toContain(`/letters/${id}/page/1`);
    expect(page).toContain(`/letters/${id}/page/2`);
    expect(page).not.toContain(`/letters/${id}/pdf`);
    expect(await (await t.get(`/letters/${id}/page/2`, t.ck)).text()).toBe("png page 2");
    expect((await t.get(`/letters/${id}/pdf`, t.ck)).status).toBe(404);
    expect((await t.get(`/letters/${id}/page/3`, t.ck)).status).toBe(404);
  });

  it("sends the signed letter to everyone picked, and suggests people as you type", async () => {
    const t = await ready();
    const { id } = await t.submit({ copyTo: [{ email: "Ravi@infystrat.com", name: "Ravi Kumar" }, { email: "client@example.com", name: "" }] });
    await t.post(`/letters/${id}/send`, t.ck, {});
    // The signer is not copied twice; the creator always gets a copy.
    expect(t.sign.sent[0]!.copies).toEqual([
      { email: "client@example.com", name: "client@example.com" },
      { email: "maker@infystrat.com", name: "maker@infystrat.com" },
    ]);
    const people = async (q: string) => (await (await t.get(`/studio/people?q=${encodeURIComponent(q)}`, t.ck)).json()) as { email: string; name: string; note: string }[];
    expect(await people("rav")).toEqual([{ email: "ravi@infystrat.com", name: "Ravi Kumar", note: "Chief Technology Officer" }]);
    expect((await people("client")).map((p) => p.email)).toEqual(["client@example.com"]);
    expect(await people("x")).toEqual([]);
    // People from Microsoft 365 come up too.
    expect(await people("priya")).toEqual([{ email: "priya.sharma@infystrat.com", name: "Priya Sharma", note: "Finance" }]);
    expect((await t.submit({ copyTo: [{ email: "nope", name: "" }] })).res.status).toBe(400);
  });

  it("refuses a role with no one assigned", async () => {
    const t = await ready();
    const r = await t.submit({}, "CEO");
    expect(r.res.status).toBe(400);
    expect(r.error).toContain("No one is assigned to CEO");
  });

  it("refuses a letter with fields still in brackets", async () => {
    const t = await ready();
    const r = await t.submit({ body: "Dear [name], welcome." });
    expect(r.res.status).toBe(400);
    expect(r.error).toBe("Still in [brackets]: Letter text. Fill these in first.");
    expect((await t.submit({ body: "See [our site](https://www.infystrat.com)." })).res.status).toBe(200);
  });

  it("accepts only JSON", async () => {
    const t = await ready();
    expect((await t.post("/studio/submit", t.ck, { role: "CTO" })).status).toBe(415);
  });

  it("sends a draft once, with the fields where the boxes are", async () => {
    const t = await ready();
    const id = (await t.submit()).id;
    const res = await t.post(`/letters/${id}/send`, t.ck, {});
    expect(res.status).toBe(303);
    expect(t.sign.sent).toHaveLength(1);
    const sent = t.sign.sent[0]!;
    expect(sent.signer).toEqual({ name: "Ravi Kumar", email: "ravi@infystrat.com" });
    expect(sent.copies).toEqual([{ email: "maker@infystrat.com", name: "maker@infystrat.com" }]);
    expect(sent.signerOtp).toBe(true);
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
    const id = (await t.submit()).id;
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
    const id = ((await (await t.app.request("/studio/submit", { method: "POST", headers: { origin: ORIGIN, cookie: ck, "content-type": "application/json" }, body: JSON.stringify({ role: "CTO", letter: LETTER }) })).json()) as { id: number }).id;
    expect((await t.post(`/letters/${id}/send`, ck, {})).status).toBe(400);
  });

  it("keeps letters private to their creator and admins", async () => {
    const t = await ready();
    const id = (await t.submit()).id;
    t.repo.upsertUser({ email: "other@infystrat.com", name: "", is_admin: false, is_creator: true, active: true });
    const other = (await t.login("other@infystrat.com"))!;
    expect((await t.get(`/letters/${id}`, other)).status).toBe(404);
    expect((await t.get(`/letters/${id}/page/1`, other)).status).toBe(404);
    const boss = (await t.login("boss@infystrat.com"))!;
    expect((await t.get(`/letters/${id}/page/1`, boss)).headers.get("content-type")).toBe("image/png");
  });

  it("deletes drafts but not sent letters", async () => {
    const t = await ready();
    const a = (await t.submit()).id;
    const b = (await t.submit()).id;
    await t.post(`/letters/${b}/send`, t.ck, {});
    await t.post(`/letters/${a}/delete`, t.ck, {});
    await t.post(`/letters/${b}/delete`, t.ck, {});
    expect(t.letters.get(a)).toBeUndefined();
    expect(t.letters.get(b)?.status).toBe("pending");
  });

  it("keeps admins who are not creators from making letters", async () => {
    const t = setup();
    const ck = (await t.login("boss@infystrat.com"))!;
    const res = await t.app.request("/studio/submit", { method: "POST", headers: { origin: ORIGIN, cookie: ck, "content-type": "application/json" }, body: JSON.stringify({ role: "CTO", letter: LETTER }) });
    expect(res.status).toBe(400);
  });
});

describe("finding markers in split text", () => {
  it("finds a marker that the PDF splits into single letters", async () => {
    const { locateFields: locate } = await import("../src/letter/locate.js");
    // The real-PDF tests cover whole words; here the text arrives letter by letter, as some Chromium builds produce it.
    const letters = (s: string, x0: number) => [...s].map((ch, i) => ({ str: ch, transform: [1, 0, 0, 1, x0 + i, 400], height: 6 }));
    const fake = { numPages: 1, getPage: async () => ({ view: [0, 0, 595, 842], getTextContent: async () => ({ items: [...letters("IX SIGNATURE BOXIX", 50), ...letters("IXDATEBOXIX", 60)] }) }) };
    const p = await locate(Buffer.from(""), () => ({ promise: Promise.resolve(fake), destroy: async () => undefined }));
    expect(p.signature.positionX).toBeCloseTo((50 / 595) * 100, 1);
    expect(p.date.positionX).toBeCloseTo((60 / 595) * 100, 1);
  });
});
