import { readFileSync, readdirSync, statSync } from 'fs';
import { join, resolve } from 'path';

/**
 * P1-06 Slice 0 — repo-level log-redaction guard (design §6 acceptance).
 *
 * Fails the build if a non-spec source file logs a template interpolation of a
 * sensitive identifier (email, phone, plate, name, message body, provider
 * error body, token, secret, …) without routing it through a redaction helper
 * first. This is the durable CI control that keeps the §2 hunt at 0 findings
 * when a new call site is added — redaction at the logger boundary is not
 * enough if a call site interpolates raw PII directly.
 *
 * Heuristic (documented, deliberately conservative): for every logger call, we
 * extract its argument text and reject it if it contains a `${sensitiveIdent}`
 * (bare identifier or property access, NOT `.length`/`.toNumber()`-style
 * derived values) while containing no redaction helper. Test files and the
 * redaction helper itself are excluded.
 */

const SRC_ROOT = resolve(__dirname, '..'); // backend/src

const LOGGER_CALLS =
  /\b(?:this\.logger|logger|requestLogger|console)\.(?:log|warn|error|verbose|debug|info)\s*\(/g;

const SENSITIVE_IDENT =
  /\$\{([A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)*)\}/g;

const REDACTION_HELPERS =
  /\b(?:redactEmail|redactPhone|maskPhone|redactPlate|redactText|redactUrl|redactStoragePath|scrubAuditState|redactSensitiveKeys|REDACTED_|redactCustomerId)\b/;

// Identifiers that must never be interpolated raw into a log line.
const SENSITIVE_NAMES = new Set([
  'email',
  'phone',
  'mobile',
  'licensePlate',
  'plate',
  'firstName',
  'lastName',
  'fullName',
  'customerName',
  'password',
  'passwd',
  'pwd',
  'token',
  'secret',
  'apiKey',
  'api_key',
  'errorBody',
  'errorbody',
  'accountNumber',
  'iban',
  'ssn',
]);

const TS_SOURCE_EXT = new Set(['.ts', '.tsx', '.js']);

function listSourceFiles(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir)) {
    if (entry === 'node_modules' || entry === 'dist') continue;
    const full = join(dir, entry);
    const st = statSync(full);
    if (st.isDirectory()) {
      if (entry === 'mfa' && dir.endsWith('/auth')) {
        // still scan; but skip nothing special
      }
      listSourceFiles(full, out);
    } else if (TS_SOURCE_EXT.has(full.slice(-3)) || full.endsWith('.tsx')) {
      if (!full.endsWith('.spec.ts') && !full.endsWith('.spec.tsx')) out.push(full);
    }
  }
  return out;
}

/** Extract the text of a call's balanced parentheses starting at `open` (index of '('). */
function extractCallArgs(text: string, open: number): string {
  let depth = 0;
  for (let i = open; i < text.length; i++) {
    const c = text[i];
    if (c === '(') depth++;
    else if (c === ')') {
      depth--;
      if (depth === 0) return text.slice(open + 1, i);
    }
  }
  return text.slice(open + 1); // unbalanced; return to end
}

function scanFile(file: string): string[] {
  const text = readFileSync(file, 'utf8');
  const findings: string[] = [];
  LOGGER_CALLS.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = LOGGER_CALLS.exec(text)) !== null) {
    const open = text.indexOf('(', m.index);
    if (open === -1) continue;
    const args = extractCallArgs(text, open);
    if (!args) continue;
    if (REDACTION_HELPERS.test(args)) continue;
    // Only inspect template-literal interpolations.
    const re = new RegExp(SENSITIVE_IDENT.source, 'g');
    let it: RegExpExecArray | null;
    while ((it = re.exec(args)) !== null) {
      const expr = it[1];
      // Skip derived values (length, toNumber, etc.) — not a raw PII value.
      if (/\.(length|toNumber|toString|valueOf)\b/.test(expr)) continue;
      const leaf = expr.split('.').pop()!.toLowerCase();
      if (SENSITIVE_NAMES.has(leaf)) {
        const line = text.slice(0, m.index).split('\n').length;
        findings.push(
          `${file.replace(SRC_ROOT, 'src')}:${line} logs \${${expr}} without redaction`,
        );
        break; // one finding per call is enough
      }
    }
  }
  return findings;
}

describe('P1-06 Slice 0 — log redaction guard (repo-wide)', () => {
  const files = listSourceFiles(SRC_ROOT);
  it('scans a meaningful number of source files', () => {
    expect(files.length).toBeGreaterThan(50);
  });

  it('never logs raw sensitive identifiers without a redaction helper', () => {
    const findings: string[] = [];
    for (const f of files) findings.push(...scanFile(f));
    expect(findings).toEqual([]);
  });
});