import { Injectable, Logger } from '@nestjs/common';
import type { Browser } from 'puppeteer';

@Injectable()
export class PdfEngineService {
  private readonly logger = new Logger(PdfEngineService.name);

  /** Prints a complete HTML page on A4. The caller escapes what people typed. */
  async print(html: string): Promise<Buffer> {
    let browser: Browser | undefined;
    try {
      // Puppeteer 25+ is ESM-only. Keeping this as a native dynamic import
      // avoids loading it when Jest imports AppModule while still loading the
      // patched package when PDF generation actually runs.
      const puppeteer = await import('puppeteer');
      browser = await puppeteer.launch({
        headless: true,
        executablePath: process.env.PUPPETEER_EXECUTABLE_PATH || undefined,
        args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage'],
      });
      const page = await browser.newPage();
      // A paper needs no scripts; without them, typed text can never run.
      await page.setJavaScriptEnabled(false);
      await page.setContent(html, { waitUntil: 'load' });

      const pdfBuffer = await page.pdf({
        format: 'A4',
        printBackground: true,
        preferCSSPageSize: true,
      });

      return Buffer.from(pdfBuffer);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.error(`[PUPPETEER ERROR] Failed to generate PDF: ${message}`);
      throw new Error('PDF Generation failed');
    } finally {
      if (browser) {
        await browser.close().catch(() => undefined);
      }
    }
  }
}
