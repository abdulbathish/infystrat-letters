import { chromium, type Browser } from "playwright-core";

let queue: Promise<unknown> = Promise.resolve();

/** Print HTML to an A4 PDF with headless Chromium. One render at a time, and the browser closes after each, to keep memory low. */
export function htmlToPdf(html: string, executablePath: string): Promise<Buffer> {
  const job = queue.then(async () => {
    let browser: Browser | undefined;
    try {
      browser = await chromium.launch({ executablePath, args: ["--no-sandbox", "--disable-dev-shm-usage", "--disable-gpu"] });
      const page = await browser.newPage();
      // The letter is self-contained: refuse every network request.
      await page.route("**/*", (route) => (route.request().url().startsWith("data:") ? route.continue() : route.abort()));
      await page.setContent(html, { waitUntil: "load" });
      await page.evaluate(() => document.fonts.ready.then(() => undefined));
      return Buffer.from(await page.pdf({ preferCSSPageSize: true, printBackground: true }));
    } finally {
      await browser?.close();
    }
  });
  queue = job.catch(() => undefined);
  return job;
}
