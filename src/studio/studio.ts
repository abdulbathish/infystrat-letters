import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { BOXES, MARKERS } from "../letter/markers.js";

/**
 * The InfyStrat Letter Studio (studio/index.html) is the letter editor. We serve it as it was built and change it only
 * through the small, checked patches below, so a new Studio build can be dropped in and any patch that no longer applies
 * fails loudly at startup instead of silently.
 *
 * Two pages come out of it:
 * - the editor, served to creators at /studio, with a bridge script that picks the signer by role and submits the letter;
 * - the print page, which the server opens in Chromium with the letter's data to make the clean, watermark-free PDF
 *   with invisible markers where Sign's signature and date fields go.
 */

const root = (p: string) => fileURLToPath(new URL(`../../${p}`, import.meta.url));

export interface StudioRole {
  code: string;
  title: string;
  holderName: string;
}

export interface Studio {
  editorHtml(opts: { nonce: string; roles: StudioRole[]; userName: string }): string;
  printHtml(letter: Record<string, unknown>): string;
  /** The same page with the "Unsigned draft" watermark kept, for the on-screen preview. */
  previewHtml(letter: Record<string, unknown>): string;
}

type Patch = [find: string, replace: string];

const SIG_LINE = `if (state.sigMode === "line") return '<div class="sig-blank"></div><div class="sig-line"></div>';`;
const PERSON_END = `(ct && ct.trim() ? '<p class="contact">' + inline(ct) + "</p>" : "") + "</div>";`;

const PATCHES: Patch[] = [
  // The server decides whether a letter is signed: only the server's print page drops the watermark.
  ["const isSigned = () => false;", "const isSigned = () => !!window.__LETTERS_PRINT__ && !window.__LETTERS_PREVIEW__;"],
  // The print page is given the letter instead of reading this browser's storage.
  [
    "let state = Object.assign(defaults(), store.get(LS_CUR, {}));",
    "let state = Object.assign(defaults(), window.__LETTERS_STATE__ || store.get(LS_CUR, {}));",
  ],
  // References come from the register when the letter is submitted, so changing department must not invent one.
  ["  if (d.code) { state.ref =", "  if (d.code && !window.__LETTERS__ && !window.__LETTERS_PRINT__) { state.ref ="],
  // The editor counts only the fields that are in use, the same way the server checks them.
  [
    `const n = TEXT_FIELDS.reduce((a, k) => a + ((String(state[k] || "").match(PH_RE) || []).length), 0);`,
    `const n = window.__LETTERS_OPEN__ ? window.__LETTERS_OPEN__(state).reduce((a, f) => a + f.n, 0) : TEXT_FIELDS.reduce((a, k) => a + ((String(state[k] || "").match(PH_RE) || []).length), 0);`,
  ],
  // Print page: an invisible marker at the top-left of the signing space, so the server can place Sign's field there.
  [
    SIG_LINE,
    `if (state.sigMode === "line") return '<div class="sig-blank">' + (window.__LETTERS_PRINT__ ? '<span class="ix-mk">${MARKERS.signature}</span>' : "") + '</div><div class="sig-line"></div>';`,
  ],
  // Print page: a "Date signed" line under the first signatory, where Sign stamps the signing date.
  [
    PERSON_END,
    `(ct && ct.trim() ? '<p class="contact">' + inline(ct) + "</p>" : "") + (window.__LETTERS_PRINT__ && sig.indexOf("${MARKERS.signature}") >= 0 ? '<div class="ix-date"><span class="ix-mk">${MARKERS.date}</span></div><p class="ix-dl">Date signed</p>' : "") + "</div>";`,
  ],
];

const EXTRA_CSS = `
/* Without this, the server's headless Chromium spaces some letters apart ("InfyS trat") in the PDF and the preview. */
* { text-rendering:geometricPrecision; }
[hidden]:not([hidden=until-found i]) { display:none !important; }
.sig-blank { position:relative; }
.ix-mk { position:absolute; top:0; left:0; font-size:6px; line-height:1; color:#fff; white-space:nowrap; }
.ix-date { position:relative; width:${BOXES.date.w}mm; height:${BOXES.date.h}mm; margin-top:4mm; border-bottom:0.6pt solid var(--ink-soft); }
.ix-dl { font-size:12px; color:var(--ink-soft); margin-top:2px; }
`;

function applyPatches(html: string): string {
  for (const [find, replace] of PATCHES) {
    const at = html.indexOf(find);
    if (at < 0 || html.indexOf(find, at + 1) >= 0) throw new Error(`Letter Studio patch does not apply exactly once: ${find.slice(0, 60)}`);
    html = html.slice(0, at) + replace + html.slice(at + find.length);
  }
  return html;
}

/** The Studio file as built, without the claude.ai wrapper in front of it and without the Google Fonts links. */
function cleanSource(raw: string): string {
  const start = raw.indexOf("<title>");
  if (start < 0) throw new Error("Letter Studio: no <title> found");
  let html = raw.slice(start);
  html = html.replace(/<link rel="preconnect"[^>]*>\s*/g, "").replace(/<link rel="stylesheet" href="https:\/\/fonts\.googleapis\.com[^>]*>\s*/g, "");
  if (/fonts\.g(oogleapis|static)\.com/.test(html)) throw new Error("Letter Studio: Google Fonts links remain");
  return html;
}

const fontCss = (plex: string, archivo: string) =>
  `@font-face{font-family:"IBM Plex Sans";src:url(${plex}) format("woff2");font-weight:400 600;font-display:block}` +
  `@font-face{font-family:"Archivo";src:url(${archivo}) format("woff2");font-weight:100 900;font-stretch:62% 125%;font-display:block}`;

/** JSON that is safe to put inside a <script> element. */
export const scriptJson = (v: unknown) =>
  JSON.stringify(v).replace(/</g, "\\u003c").replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029");

const doc = (head: string, body: string) => `<!doctype html><html lang="en-GB"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">${head}</head><body>${body}</body></html>`;

export function loadStudio(path = root("studio/index.html"), bridgePath = root("studio/bridge.js")): Studio {
  const base = applyPatches(cleanSource(readFileSync(path, "utf8")));
  const bridge = readFileSync(bridgePath, "utf8");
  const b64 = (name: string) => `data:font/woff2;base64,${readFileSync(root(`assets/${name}`)).toString("base64")}`;
  const printFonts = fontCss(b64("IBMPlexSans.woff2"), b64("Archivo.woff2"));
  const webFonts = fontCss("/brand/plex.woff2", "/brand/archivo.woff2");
  const main = base.indexOf("<script>");
  if (main < 0) throw new Error("Letter Studio: no <script> found");

  return {
    editorHtml({ nonce, roles, userName }) {
      const withNonce = base.slice(0, main) + `<script nonce="${nonce}">` + base.slice(main + "<script>".length);
      const cfg = `<script nonce="${nonce}">window.__LETTERS__=${scriptJson({ roles, userName })};</script>`;
      const head = `<style>${webFonts}${EXTRA_CSS}</style><link rel="icon" href="/favicon.ico">`;
      return doc(head, cfg + withNonce + `<script nonce="${nonce}">${bridge}</script>`);
    },
    printHtml(letter) {
      const cfg = `<script>window.__LETTERS_PRINT__=true;window.__LETTERS_STATE__=${scriptJson(letter)};</script>`;
      return doc(`<style>${printFonts}${EXTRA_CSS}</style>`, cfg + base);
    },
    previewHtml(letter) {
      const cfg = `<script>window.__LETTERS_PRINT__=true;window.__LETTERS_PREVIEW__=true;window.__LETTERS_STATE__=${scriptJson(letter)};</script>`;
      return doc(`<style>${printFonts}${EXTRA_CSS}.page{box-shadow:none!important}</style>`, cfg + base);
    },
  };
}
