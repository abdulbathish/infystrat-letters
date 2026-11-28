import { BOXES, MARKERS } from "./template.js";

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
export async function locateFields(pdf: Buffer): Promise<Placement> {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const task = pdfjs.getDocument({ data: new Uint8Array(pdf), disableFontFace: true, useSystemFonts: false });
  const doc = await task.promise;
  const found: Partial<Record<keyof typeof MARKERS, FieldPlace>> = {};
  try {
    for (let p = 1; p <= doc.numPages; p++) {
      const page = await doc.getPage(p);
      const [, , pw, ph] = page.view as [number, number, number, number];
      const content = await page.getTextContent();
      for (const item of content.items) {
        if (!("str" in item)) continue;
        for (const key of Object.keys(MARKERS) as (keyof typeof MARKERS)[]) {
          if (found[key] || !item.str.includes(MARKERS[key])) continue;
          const [, , , , x = 0, y = 0] = item.transform as number[];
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
    }
    if (!found.signature || !found.date) throw new Error("Could not find the signature box in the PDF");
    return { pageCount: doc.numPages, signature: found.signature, date: found.date };
  } finally {
    await task.destroy();
  }
}
