import { BOXES, MARKERS } from "./markers.js";

const A4_MM = { w: 210, h: 297 };

export interface FieldPlace {
  page: number; // 1-based
  positionX: number; // % of page width
  positionY: number; // % of page height, from the top
  width: number; // %
  height: number; // %
}

export interface Placement {
  pageCount: number;
  signature: FieldPlace;
  date: FieldPlace;
}

const round = (n: number) => Math.round(n * 100) / 100;

/** Find the invisible markers in the printed PDF and turn them into the page-percent boxes Sign expects. */
type OpenPdf = (pdf: Buffer) => { promise: Promise<any>; destroy: () => Promise<void> };

const openWithPdfjs: OpenPdf = (pdf) => {
  const ready = import("pdfjs-dist/legacy/build/pdf.mjs").then((pdfjs) => pdfjs.getDocument({ data: new Uint8Array(pdf), disableFontFace: true, useSystemFonts: false }));
  return { promise: ready.then((t) => t.promise), destroy: () => ready.then((t) => t.destroy()) };
};

export async function locateFields(pdf: Buffer, open: OpenPdf = openWithPdfjs): Promise<Placement> {
  const task = open(pdf);
  const doc = await task.promise;
  const found: Partial<Record<keyof typeof MARKERS, FieldPlace>> = {};
  try {
    for (let p = 1; p <= doc.numPages; p++) {
      const page = await doc.getPage(p);
      const [, , pw, ph] = page.view as [number, number, number, number];
      const content = await page.getTextContent();
      // Some Chromium builds split text into single letters or odd pieces, so join the page's text without
      // whitespace and remember which piece each letter came from.
      const items = (content.items as { str?: string; transform: number[]; height: number }[]).filter((i): i is { str: string; transform: number[]; height: number } => typeof i.str === "string");
      let text = "";
      const owner: number[] = [];
      items.forEach((item, n) => {
        for (const ch of item.str) {
          if (/\s/.test(ch)) continue;
          text += ch;
          owner.push(n);
        }
      });
      for (const key of Object.keys(MARKERS) as (keyof typeof MARKERS)[]) {
        const at = text.indexOf(MARKERS[key]);
        if (found[key] || at < 0) continue;
        const item = items[owner[at]!]!;
        const [, , , , x = 0, y = 0] = item.transform;
        const box = BOXES[key];
        // The marker's baseline sits about its own height below the box top.
        const top = ph - y - (item.height || 0);
        found[key] = {
          page: p,
          positionX: round((x / pw) * 100),
          positionY: round((Math.max(0, top) / ph) * 100),
          width: round((box.w / A4_MM.w) * 100),
          height: round((box.h / A4_MM.h) * 100),
        };
      }
    }
    if (!found.signature || !found.date) throw new Error("Could not find the signature box in the PDF");
    return { pageCount: doc.numPages, signature: found.signature, date: found.date };
  } finally {
    await task.destroy();
  }
}
