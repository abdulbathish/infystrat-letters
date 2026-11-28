import type { FieldPlace } from "../letter/locate.js";

export interface SendRequest {
  title: string;
  externalId: string;
  fileName: string;
  pdf: Buffer;
  signer: { name: string; email: string };
  signature: FieldPlace;
  date: FieldPlace;
  subject: string;
  message: string;
}

export interface SignApi {
  /** Create the envelope with its signer and fields, then send it. Returns the envelope id. */
  send(req: SendRequest): Promise<string>;
}

export class SignError extends Error {}

/** InfyStrat Sign (Documenso v2.18) API v2 client. */
export class SignClient implements SignApi {
  constructor(
    private baseUrl: string,
    private token: string,
    private fetchImpl: typeof fetch = fetch,
  ) {}

  private async call(path: string, init: RequestInit): Promise<unknown> {
    let res: Response;
    try {
      res = await this.fetchImpl(new URL(`/api/v2${path}`, this.baseUrl), {
        ...init,
        headers: { authorization: `Bearer ${this.token}`, ...(init.headers ?? {}) },
        signal: AbortSignal.timeout(30_000),
      });
    } catch (e) {
      const cause = e instanceof Error ? ((e.cause as Error | undefined)?.message ?? e.message) : String(e);
      throw new SignError(`Could not reach InfyStrat Sign at ${this.baseUrl} (${cause})`);
    }
    const text = await res.text();
    if (!res.ok) {
      let msg = text.slice(0, 300);
      try {
        msg = (JSON.parse(text) as { message?: string }).message ?? msg;
      } catch {}
      throw new SignError(`InfyStrat Sign ${path} failed (${res.status}): ${msg}`);
    }
    return text ? JSON.parse(text) : {};
  }

  async send(req: SendRequest): Promise<string> {
    const field = (type: "SIGNATURE" | "DATE", f: FieldPlace) => ({ type, identifier: 0, ...f });
    const payload = {
      title: req.title.slice(0, 250),
      type: "DOCUMENT",
      externalId: req.externalId,
      recipients: [
        {
          email: req.signer.email,
          name: req.signer.name,
          role: "SIGNER",
          signingOrder: 1,
          fields: [field("SIGNATURE", req.signature), field("DATE", req.date)],
        },
      ],
      meta: { subject: req.subject.slice(0, 250), message: req.message.slice(0, 5000), distributionMethod: "EMAIL" },
    };
    const form = new FormData();
    form.append("payload", JSON.stringify(payload));
    form.append("files", new Blob([new Uint8Array(req.pdf)], { type: "application/pdf" }), req.fileName);
    const created = (await this.call("/envelope/create", { method: "POST", body: form })) as { id?: string };
    if (!created.id) throw new SignError("InfyStrat Sign did not return an envelope id");
    await this.call("/envelope/distribute", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ envelopeId: created.id }),
    });
    return created.id;
  }
}
