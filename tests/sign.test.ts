import { describe, expect, it } from "vitest";
import { SignClient } from "../src/sign/client.js";

const place = { page: 2, positionX: 8.6, positionY: 21.7, width: 29.5, height: 6.7 };
const req = {
  title: "HR/LTR/2026/0001 · Experience letter",
  externalId: "letters:1",
  fileName: "InfyStrat-HR-LTR-2026-0001.pdf",
  pdf: Buffer.from("%PDF-1.7 test"),
  signer: { name: "Ravi", email: "ravi@infystrat.com" },
  signature: place,
  date: { ...place, positionY: 33.7, width: 19, height: 2.4 },
  subject: "Please sign",
  message: "Hello",
  copies: [{ name: "Jane Doe", email: "jane@example.com" }],
  signerOtp: true,
};

describe("InfyStrat Sign client", () => {
  it("creates the envelope with the signer and both fields, then sends it", async () => {
    const calls: { url: string; init: RequestInit }[] = [];
    const fake = (async (url: URL, init: RequestInit) => {
      calls.push({ url: String(url), init });
      return new Response(JSON.stringify(calls.length === 1 ? { id: "envelope_abc" } : { success: true }), { status: 200 });
    }) as unknown as typeof fetch;
    const id = await new SignClient("https://sign.example", "api_123", fake).send(req);
    expect(id).toBe("envelope_abc");
    expect(calls.map((c) => c.url)).toEqual(["https://sign.example/api/v2/envelope/create", "https://sign.example/api/v2/envelope/distribute"]);
    expect((calls[0]!.init.headers as Record<string, string>).authorization).toBe("Bearer api_123");
    const form = calls[0]!.init.body as FormData;
    const payload = JSON.parse(String(form.get("payload")));
    expect(payload.type).toBe("DOCUMENT");
    expect(payload.recipients[0].accessAuth).toEqual(["TWO_FACTOR_AUTH"]);
    expect(payload.recipients[1]).toEqual({ email: "jane@example.com", name: "Jane Doe", role: "CC", signingOrder: 2 });
    expect(payload.externalId).toBe("letters:1");
    expect(payload.recipients[0]).toMatchObject({ email: "ravi@infystrat.com", role: "SIGNER" });
    expect(payload.recipients[0].fields.map((f: { type: string }) => f.type)).toEqual(["SIGNATURE", "DATE"]);
    expect(payload.recipients[0].fields[0]).toMatchObject({ page: 2, positionX: 8.6, identifier: 0 });
    expect((form.get("files") as File).type).toBe("application/pdf");
    expect(JSON.parse(String(calls[1]!.init.body))).toEqual({ envelopeId: "envelope_abc" });
  });

  it("reports Sign's own error message", async () => {
    const fake = (async () => new Response(JSON.stringify({ message: "Invalid API token" }), { status: 401 })) as unknown as typeof fetch;
    await expect(new SignClient("https://sign.example", "bad", fake).send(req)).rejects.toThrow("(401): Invalid API token");
  });

  it("says when Sign can't be reached", async () => {
    const fake = (async () => {
      throw new TypeError("fetch failed", { cause: new Error("ECONNREFUSED") });
    }) as unknown as typeof fetch;
    await expect(new SignClient("https://sign.example", "t", fake).send(req)).rejects.toThrow("Could not reach InfyStrat Sign at https://sign.example (ECONNREFUSED)");
  });

  it("downloads the signed PDF of an envelope's document", async () => {
    const urls: string[] = [];
    const fake = (async (url: URL) => {
      urls.push(String(url));
      return urls.length === 1
        ? new Response(JSON.stringify({ id: "envelope_abc", envelopeItems: [{ id: "item_1" }] }), { status: 200 })
        : new Response(new Uint8Array([37, 80, 68, 70]), { status: 200, headers: { "content-type": "application/pdf" } });
    }) as unknown as typeof fetch;
    const pdf = await new SignClient("https://sign.example", "api_123", fake).downloadSigned("envelope_abc");
    expect(pdf.toString()).toBe("%PDF");
    expect(urls).toEqual(["https://sign.example/api/v2/envelope/envelope_abc", "https://sign.example/api/v2/envelope/item/item_1/download?version=signed"]);
  });
});
