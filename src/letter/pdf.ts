import { chromium, type Browser, type Page } from "playwright-core";

let queue: Promise<unknown> = Promise.resolve();

/** Print HTML to an A4 PDF with headless Chromium. One render at a time, and the browser closes after each, to keep memory low. */
export function htmlToPdf(html: string, executablePath: string): Promise<Buffer> {
  return withPage(executablePath, html, async (page) => Buffer.from(await page.pdf({ preferCSSPageSize: true, printBackground: true })));
}

/** Screenshot each A4 `.page` of a Studio page as a PNG, for an on-screen preview that is not the PDF. */
export function htmlToPagePngs(html: string, executablePath: string): Promise<Buffer[]> {
  return withPage(executablePath, html, async (page) => {
    await page.evaluate(() => {
      const pages = document.getElementById("pages");
      if (pages) pages.style.transform = "none";
    });
    const out: Buffer[] = [];
    for (const el of await page.$$(".page")) out.push(Buffer.from(await el.screenshot({ type: "png" })));
    return out;
  });
}

function withPage<T>(executablePath: string, html: string, fn: (page: Page) => Promise<T>): Promise<T> {
  const job = queue.then(async () => {
    let browser: Browser | undefined;
    try {
      browser = await chromium.launch({ executablePath, args: ["--no-sandbox", "--disable-dev-shm-usage", "--disable-gpu"] });
      const page = await browser.newPage({ viewport: { width: 1800, height: 1200 }, deviceScaleFactor: 1.5 });
      // The letter is self-contained: refuse every network request.
      await page.route("**/*", (route) => (route.request().url().startsWith("data:") ? route.continue() : route.abort()));
      await page.setContent(html, { waitUntil: "load" });
      await page.evaluate(() => document.fonts.ready.then(() => undefined));
      return await fn(page);
    } finally {
      await browser?.close();
    }
  });
  queue = job.catch(() => undefined);
  return job;
}
