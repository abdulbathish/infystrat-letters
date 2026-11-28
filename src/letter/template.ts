import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { CLASSIFICATIONS, type Classification, departmentName } from "./departments.js";

const asset = (name: string) => readFileSync(fileURLToPath(new URL(`../../assets/${name}`, import.meta.url))).toString("base64");
const ASSETS = {
  logo: asset("logo-white-h.png"),
  lotus: asset("lotus.png"),
  plex: asset("IBMPlexSans.woff2"),
  archivo: asset("Archivo.woff2"),
};

/** Invisible words drawn at the top-left corner of the boxes where Sign places its fields. */
export const MARKERS = { signature: "IXSIGNATUREBOXIX", date: "IXDATEBOXIX" } as const;
/** Box sizes in millimetres on an A4 page. */
export const BOXES = { signature: { w: 62, h: 20 }, date: { w: 40, h: 7 } } as const;

export interface LetterContent {
  reference: string;
  department: string;
  contactEmail: string;
  classification: Classification;
  date: string; // YYYY-MM-DD
  title: string;
  recipientName: string;
  recipientLines: string; // address, one per line
  greeting: string;
  body: string; // paragraphs separated by a blank line
  closing: string;
  signerName: string;
  signerTitle: string;
}

export function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

export function formatDate(iso: string): string {
  const d = new Date(`${iso}T12:00:00Z`);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
}

const lines = (s: string) =>
  s
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .map(escapeHtml);

const paragraphs = (s: string) =>
  s
    .replace(/\r\n/g, "\n")
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p) => `<p>${p.split("\n").map((l) => escapeHtml(l.trim())).join("<br>")}</p>`)
    .join("\n");

const CSS = `
@font-face{font-family:"IBM Plex Sans";src:url(data:font/woff2;base64,${ASSETS.plex}) format("woff2");font-weight:400 600}
@font-face{font-family:"Archivo";src:url(data:font/woff2;base64,${ASSETS.archivo}) format("woff2");font-weight:100 900;font-stretch:62% 125%}
:root{--paper:#FFFFFF;--ink:#16203A;--ink-soft:#556079;--line:#D8DFEA;--navy:#002369;--blue:#2256A2;--magenta:#EF5999;--orange:#F36E23;--yellow:#FCC218;--green:#7DA83F;
--sans:"IBM Plex Sans","Helvetica Neue",Arial,sans-serif;--display:"Archivo","IBM Plex Sans",Arial,sans-serif;color-scheme:light}
*{box-sizing:border-box}
@page{size:A4;margin:0}
html,body{margin:0;padding:0}
body{background:var(--paper);color:var(--ink);font-family:var(--sans);font-size:12.6px;line-height:1.6;-webkit-print-color-adjust:exact;print-color-adjust:exact}
.sheet{width:210mm}
.pad{padding-inline:18mm}
p{margin:0;orphans:3;widows:3}
.disp{font-family:var(--display);font-stretch:112%;font-weight:600;letter-spacing:-.015em}
.bar{display:grid;grid-template-columns:repeat(5,1fr);height:1.6mm}
.bar i:nth-child(1){background:var(--magenta)}.bar i:nth-child(2){background:var(--orange)}.bar i:nth-child(3){background:var(--yellow)}.bar i:nth-child(4){background:var(--green)}.bar i:nth-child(5){background:var(--blue)}
.lh{position:fixed;top:0;left:0;right:0;z-index:2;background:var(--navy);background-image:radial-gradient(rgba(169,196,255,.14) 1px,transparent 1.2px);background-size:9px 9px;color:#fff}
.lh-in{display:flex;justify-content:space-between;align-items:center;gap:20px;padding:7mm 18mm 6.5mm}
.logo{height:12mm;width:auto;display:block}
.issuer{text-align:right;display:flex;flex-direction:column;font-size:10.5px;color:#C9D8F5;line-height:1.5}
.issuer .disp{color:#fff;font-size:14px;margin-bottom:2px}
.frame{width:100%;border-collapse:collapse}.frame td{padding:0;vertical-align:top}
.sp-top{height:36mm}.sp-bot{height:27mm}
.lf{position:fixed;bottom:0;left:0;right:0;z-index:2;background:var(--paper)}
.lf-in{margin-inline:18mm;padding-block:4mm 4.5mm;border-top:.6pt solid var(--line);display:grid;grid-template-columns:auto minmax(0,1fr) auto;gap:4px 12px;align-items:center;font-size:9.2px;line-height:1.55;color:var(--ink-soft)}
.lf-col{display:flex;flex-direction:column;min-width:0}
.lf-col b{color:var(--navy);font-weight:600;font-size:10px}
.lf-col.r{text-align:right}
.lf-col .cls{color:var(--magenta);font-weight:500}
.lotus{width:10mm;height:auto;display:block}
.title{display:flex;flex-direction:column;gap:8px}
.label{display:flex;gap:12px;align-items:baseline;font-size:12px;font-weight:600;color:var(--blue)}
.label .int{color:var(--magenta);padding-left:12px;border-left:1px solid var(--line)}
h1{font-size:24px;line-height:1.15;color:var(--navy);margin:0}
.memo{margin:8px 0 0;display:grid;grid-template-columns:repeat(3,minmax(0,1fr));border-block:1px solid var(--line)}
.memo div{padding:9px 12px 10px 0;display:flex;flex-direction:column;gap:1px;min-width:0}
.memo div+div{padding-left:12px;border-left:1px solid var(--line)}
.memo dt{font-size:11px;color:var(--ink-soft)}.memo dd{margin:0;font-weight:600;font-size:12.8px;overflow-wrap:anywhere}
.body{padding-block:7mm 6mm;display:flex;flex-direction:column;gap:9px}
.addr{margin-bottom:6px;color:var(--ink)}
.addr b{font-weight:600}
.sign{margin-top:10px;display:flex;flex-direction:column;gap:3px;break-inside:avoid;page-break-inside:avoid}
.box{position:relative;margin:6px 0 4px;border-bottom:1px solid var(--ink-soft)}
.box.sig{width:${BOXES.signature.w}mm;height:${BOXES.signature.h}mm}
.box.date{width:${BOXES.date.w}mm;height:${BOXES.date.h}mm;margin-top:2px}
.mk{position:absolute;top:0;left:0;font-size:3px;line-height:1;color:#fff;white-space:nowrap}
.who{font-size:15px;color:var(--navy)}
.role{color:var(--ink-soft);font-size:12.5px}
.dl{font-size:11px;color:var(--ink-soft)}
`;

export function renderLetterHtml(l: LetterContent): string {
  const dept = escapeHtml(departmentName(l.department));
  const email = escapeHtml(l.contactEmail);
  const cls = CLASSIFICATIONS[l.classification];
  const addr = lines(l.recipientLines);
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${escapeHtml(l.reference)}</title><style>${CSS}</style></head><body>
<main class="sheet">
  <header class="lh">
    <div class="lh-in">
      <img class="logo" src="data:image/png;base64,${ASSETS.logo}" alt="InfyStrat">
      <div class="issuer"><span class="disp">${dept}</span><span>InfyStrat Software Services</span><span>${email} · www.infystrat.com</span></div>
    </div>
    <div class="bar"><i></i><i></i><i></i><i></i><i></i></div>
  </header>
  <table class="frame" role="presentation">
    <thead><tr><td><div class="sp-top"></div></td></tr></thead>
    <tbody><tr><td>
      <section class="title pad">
        <div class="label">Letter${l.classification !== "Public" ? ` <span class="int">${escapeHtml(l.classification)}</span>` : ""}</div>
        <h1 class="disp">${escapeHtml(l.title)}</h1>
        <dl class="memo">
          <div><dt>To</dt><dd>${escapeHtml(l.recipientName)}</dd></div>
          <div><dt>Date</dt><dd>${escapeHtml(formatDate(l.date))}</dd></div>
          <div><dt>Reference</dt><dd>${escapeHtml(l.reference)}</dd></div>
        </dl>
      </section>
      <div class="body pad">
        ${addr.length ? `<p class="addr"><b>${escapeHtml(l.recipientName)}</b><br>${addr.join("<br>")}</p>` : ""}
        ${l.greeting.trim() ? `<p>${escapeHtml(l.greeting.trim())}</p>` : ""}
        ${paragraphs(l.body)}
        <div class="sign">
          <p>${escapeHtml(l.closing.trim() || "Yours sincerely,")}</p>
          <div class="box sig"><span class="mk">${MARKERS.signature}</span></div>
          <p class="who disp">${escapeHtml(l.signerName)}</p>
          <p class="role">${escapeHtml(l.signerTitle)}, InfyStrat Software Services</p>
          <div class="box date"><span class="mk">${MARKERS.date}</span></div>
          <p class="dl">Date signed</p>
        </div>
      </div>
    </td></tr></tbody>
    <tfoot><tr><td><div class="sp-bot"></div></td></tr></tfoot>
  </table>
  <footer class="lf">
    <div class="lf-in">
      <img class="lotus" src="data:image/png;base64,${ASSETS.lotus}" alt="">
      <div class="lf-col"><b>InfyStrat Software Services</b><span>Global HQ · 14 Eglin Road, Sunninghill, Sandton, Johannesburg 2191, South Africa</span>${cls ? `<span class="cls">${escapeHtml(cls)}</span>` : ""}</div>
      <div class="lf-col r"><span>T +27 010 109 4100</span><span>E ${email}</span><b>www.infystrat.com</b></div>
    </div>
    <div class="bar"><i></i><i></i><i></i><i></i><i></i></div>
  </footer>
</main>
</body></html>`;
}
