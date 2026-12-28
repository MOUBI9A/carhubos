import { ForbiddenException } from '@nestjs/common';

/** The address of the public demo: a copy of the example agency (prisma/demo/public-demo.sql). Nobody else can take this name. */
export const DEMO_SLUG = 'demo';
/** The people of the demo have no mailbox and no password: nobody writes to them, nobody logs in as them. */
export const DEMO_MAIL = '@demo.carhub.codes';
/** The client of the demo (prisma/demo/public-demo-client.sql). Clients belong to no agency, so they are found by address. */
export const DEMO_CLIENT = `client${DEMO_MAIL}`;
export const DEMO_HOURS = 3;
/** Openings of the demo are counted next to the visits of websites, one number for each day. */
export const demoDayKey = (day: string) => `open:${day}`;

/**
 * Asks a question with POST, so that nothing about a client is in an address. It saves nothing.
 * One more door stays open: a visitor can tell us what is hard (feedback/feedback.service.ts keeps it few).
 */
const QUESTIONS = [/\/trust\/assess$/, /\/api\/feedback$|^\/feedback$/];
/** Opens a link that lets the reader change something. */
const MAKES_A_LINK = [/\/work-orders\/[^/]+\/share-link$/];

/** Anybody on the internet can be inside the demo: they look at everything and change nothing. */
export function demoMay(method: string, url: string): boolean {
  const path = url.split('?')[0].replace(/\/+$/, '');
  if (MAKES_A_LINK.some((p) => p.test(path))) return false;
  return method === 'GET' || method === 'HEAD' || (method === 'POST' && QUESTIONS.some((p) => p.test(path)));
}

export function assertDemoMay(request: { method: string; originalUrl?: string; url: string }): void {
  if (!demoMay(request.method, request.originalUrl ?? request.url)) {
    throw new ForbiddenException({ statusCode: 403, code: 'DEMO_ONLY', message: 'This is the demo: nothing is saved here.' });
  }
}
