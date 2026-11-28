# InfyStrat Letter Studio: handover for the signing app

This is a static page for writing InfyStrat letters on the company letterhead and printing them to A4 PDF. It has no build tooling or server, and every letter it produces is an **unsigned draft**. The signing app should take over from that point: it signs and issues the final letter, and that removes the watermark.

## Files

| Path | What it is |
| --- | --- |
| `index.html` | The whole app in one file, for hosting (CSS, JS and logos are inline; fonts come from Google Fonts). |
| `src/head.html` | `<title>`, font links and all CSS: the app UI, then the letter (`.page`, `.lh`, `.flow`, `.lf`, `.wm*`), then `@media print`. |
| `src/body.html` | Markup, the `<template id="pageTpl">` for one A4 page, and all JS (data, templates, rendering, pagination, storage). |
| `src/build.py` | `python3 src/build.py <outdir>` puts the logo PNGs in as base64 (`__LOGOW__`, `__LOTUS__`) and writes `index.html` (a full document) and `letterhead.html` (the claude.ai preview version, without a doctype). The logos come from `../infystrat-documents-project/tools/assets/`. |
| `InfyStrat-Letter-sample-*.pdf` | Sample output. |

Edit `src/`, rebuild, and don't edit `index.html` by hand.

## Letter data model

The app holds one plain object, `state`. It is all strings except where a type is given below, and is saved as JSON.

| Group | Fields |
| --- | --- |
| Template | `tpl` (template id) |
| Issuer | `dept`, `deptCustom` (used when dept is "Other"), `email` (department email, shown in the header) |
| Office/footer | `office` (office id or `"custom"`), `oCompany`, `oOffice` (one footer line), `oPhone`, `oEmail`, `oWeb` |
| Meta | `type` (label, e.g. "Offer of employment"), `cls` (`none` \| `confidential` \| `personal` \| `internal`), `clsText` (footer line), `ref` (e.g. `HR/LTR/2026/01`), `date`, `due` (ISO `YYYY-MM-DD`), `yourRef` |
| Recipient | `rName`, `rTitle`, `rOrg`, `rAddr` (multi-line). If all are empty, the letter reads as "To whom it may concern" |
| Content | `subject`, `salutation`, `body` (light markup, see below), `closing`, `encl`, `cc` |
| Recipient sign-back | `accept` (bool), `acceptText` (an "Acceptance" box, or "Acknowledgement" if the text contains "acknowledge") |
| Signatory 1 | `sName`, `sTitle`, `sOrg`, `sContact`, `sigMode` (`line` \| `image` \| `typed` \| `none`), `sigImg` (PNG data URL) |
| Signatory 2 | `two` (bool), `s2Name`, `s2Title`, `s2Org` |

Body markup: a blank line starts a paragraph, `- ` makes bullets, `1. ` a numbered list, `## ` a small heading, `Label :: detail` a row in a details table, `**bold**` bold text and `[text](https://…)` a link. Text in `[square brackets]` is an unfilled field. It is highlighted on screen and counted in the top bar. Treat a letter that still has any bracketed fields as **not ready to sign**.

To read the letter from the page, use `window.InfyStratLetter.getLetter()`, which returns a deep copy of `state`, and `window.InfyStratLetter.pageCount()`.

## Storage (browser only)

| localStorage key | Contents |
| --- | --- |
| `infystrat-letter-current-v2` | The letter being edited (autosaved) |
| `infystrat-letter-drafts-v1` | `[{ saved: epochMs, data: state }]`, up to 40 |
| `infystrat-signatories-v1` | `[{ sName, sTitle, sOrg, sContact, sigMode, sigImg }]` |

Nothing is sent to a server. The page also has Copy as JSON and Import JSON, which use the same `state` shape. That JSON is the simplest thing to hand to the signing app.

## Watermark and the signing hook

Each page carries three layers, all marked `data-unsigned`:
- `.wm-band`: a band under the header reading "Unsigned draft · Not valid until signed and issued by InfyStrat · {ref}"
- `.wm`: a tiled SVG pattern reading "UNSIGNED DRAFT / NOT VALID · {ref}" across the whole sheet (built by `wmTile()`)
- `.wm-big`: a large rotated "UNSIGNED"

They are hidden only when **`isSigned()`** in `src/body.html` returns true. Today it is hard-wired:

```js
/* Signing hook. A later version replaces this with the real signing step */
const isSigned = () => false;
```

The band takes up space in the layout, so removing it reflows the pages. Re-run `render()` after the signed state changes.

**Important:** a browser-only flag can't be trusted, because anyone can edit the page or call the function from the developer tools. The signed letter should therefore be produced on the signing service's side, not by flipping a flag in the browser.

## Signature block

The signature block is built in `buildBlocks()` as one unbreakable `.keep` block, containing the closing line and then `.signs`, a grid of one or two `.sign` columns. Each column holds the signature area, the name (`.who`), the title (`.role`), the department or company (`.org`) and an optional contact line.

The signature area is 16–19 mm tall and depends on `sigMode`:
- `line`: an empty space and a line, to sign by hand
- `image`: `<img class="sig-img">` (max 19 × 68 mm)
- `typed`: a script font

**Where the signed signature goes:** replace the `sigArea()` output for signatory 1 with the verified signature image. Do the same for signatory 2, whose area is currently always a hand-signing line. A seal or QR code for verification fits best to the right of the signatures inside `.signs`, or as a short line under it (for example "Verify at sign.infystrat.com/{ref}"). Keep it inside `.keep` so it never separates from the signature.

The recipient's sign-back box (`.accept`, with Name / Signature / Date lines) is a separate block after the signature.

## Pagination, printing and PDF

- `paginate()` lays the content out into real `.page` elements of 210 × 297 mm each. The same layout is used on screen and in print, so what you see is what prints.
- Each page is built from `#pageTpl`: header (`.lh`), watermark band, content area (`.flow`), footer (`.lf`) and watermark layers.
- Blocks go into `.flow` until it overflows. Paragraphs are split word by word, keeping inline tags intact, and lists and details tables are split by row.
- Headings never sit at the bottom of a page. The signature block never splits, and it never lands alone on a page because the last paragraph moves over with it.
- Pages 2 onwards start with a "type · subject … ref · continued" line, and every footer shows "Page X of Y".
- Print CSS: `@page { size: A4; margin: 0 }`, one `.page` per sheet, and the app UI is hidden.
- Browser: the user chooses Print, then Save as PDF (A4, margins None). `print-color-adjust: exact` makes the navy band and the watermark print.
- Server-side PDF (recommended for signed output): load the page with the letter JSON in Chromium or Playwright, wait for `document.fonts.ready`, then run `page.pdf({ preferCSSPageSize: true, printBackground: true })`. This is how the samples were made.

## Office data

`OFFICES` in `src/body.html` is copied from the `infystrat-web` repo, `data/offices.ts`. It has 10 offices with full addresses: Johannesburg (Global HQ), Bengaluru, Nairobi, Lagos, Dubai, London, Kraków, Dover, Cupertino and Singapore, plus a `custom` option. Dubai, Kraków and Singapore have no phone number, so their footer leaves it out. The offices marked as proposed (Chicago, Morocco, Qatar, Saudi Arabia, New Zealand) have no address, so they are left out. Better long term: read the list from one shared source so the website and the letters can't drift apart.

## Suggested integration

1. Read the letter: use Import or Copy JSON, or `InfyStratLetter.getLetter()`. Alternatively, have the studio POST `state` to the signing app.
2. Validate it: no bracketed fields left, the reference is unique and next in its series, and the date and signatory are set.
3. Sign on the server: put in the authorised signature (and seal or QR), set the signed state, render with Chromium to PDF, then hash and store the PDF along with the signer, the time and the reference.
4. Issue it: return the signed PDF. The studio itself should only ever produce drafts.

## Open items

- `isSigned()` is hard-wired to `false`. The signing app owns the real check.
- Reference numbers aren't checked for uniqueness. They should come from a register, for example the signing app.
- Saved signatures sit in localStorage. Once signing exists, remove the image upload, or limit it to drafts only.
- The template wording is sample text, so HR or legal should review the offer, warning and salary templates before real use.
- Second signatories always sign by hand, so they need the same image or verified-signature option.
- There's no login, so anyone who has the hosted URL can make drafts. Put it behind the company sign-in when you host it.
